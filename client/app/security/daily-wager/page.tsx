"use client";

import React, { useEffect, useState, useRef, useMemo } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogTrigger,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { DailyWagerService, DailyWorker, WorkerAttendanceRecord, BatchAttendancePayload } from "@/middleware/services/security/dailyWagerService";
import {
  Loader2,
  Plus,
  Clock,
  UserCheck,
  ChevronLeft,
  ChevronRight,
  Edit,
  Trash,
  Calendar,
  BookOpen,
  FileSpreadsheet,
  Download,
  PlusCircle,
  CalendarDays,
  CheckCircle2,
  Search,
  ArrowUpDown,
  Moon,
  Sun,
} from "lucide-react";
import { format, differenceInMinutes, isValid } from "date-fns";
import useSearchStore from "@/stores/searchStore";
import * as XLSX from "xlsx";

const MONTHS = [
  { value: "1", label: "January" },
  { value: "2", label: "February" },
  { value: "3", label: "March" },
  { value: "4", label: "April" },
  { value: "5", label: "May" },
  { value: "6", label: "June" },
  { value: "7", label: "July" },
  { value: "8", label: "August" },
  { value: "9", label: "September" },
  { value: "10", label: "October" },
  { value: "11", label: "November" },
  { value: "12", label: "December" },
];

const YEARS = ["2024", "2025", "2026", "2027"];

const addOneDay = (dateStr: string) => {
  try {
    const parts = dateStr.split("-").map(Number);
    const d = new Date(parts[0], parts[1] - 1, parts[2]);
    d.setDate(d.getDate() + 1);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  } catch {
    return dateStr;
  }
};

interface RowGrossResult {
  text: string;
  isNight: boolean;
  hours: number;
}

const calculateRowGross = (inTime: string, outTime: string, forcedNight?: boolean): RowGrossResult => {
  if (!inTime || !outTime) return { text: "--", isNight: false, hours: 0 };
  try {
    const [h1, m1] = inTime.split(":").map(Number);
    const [h2, m2] = outTime.split(":").map(Number);
    let diff = h2 * 60 + m2 - (h1 * 60 + m1);
    const isNight = diff < 0 || Boolean(forcedNight);
    if (diff < 0) {
      diff += 24 * 60;
    }
    if (diff <= 0) return { text: "--", isNight: false, hours: 0 };
    const hrs = Math.floor(diff / 60);
    const mins = diff % 60;
    return {
      text: `${hrs}h ${mins}m`,
      isNight,
      hours: Number((diff / 60).toFixed(2)),
    };
  } catch {
    return { text: "--", isNight: false, hours: 0 };
  }
};

export default function DailyWagerPage() {
  const [dailyWorkers, setDailyWorkers] = useState<DailyWorker[]>([]);
  const [allWorkers, setAllWorkers] = useState<DailyWorker[]>([]);
  const [dailyWorkerSearch, setDailyWorkerSearch] = useState("");
  const [dailyWorkerSortOrder, setDailyWorkerSortOrder] = useState<"asc" | "desc">("asc");
  const [todayEntries, setTodayEntries] = useState<WorkerAttendanceRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const dataFetched = useRef(false);
  const [submitting, setSubmitting] = useState(false);

  // Alphabetical & Search filtered Daily Workers
  const filteredSortedDailyWorkers = useMemo(() => {
    let list = [...dailyWorkers];

    if (dailyWorkerSearch.trim()) {
      const q = dailyWorkerSearch.toLowerCase().trim();
      list = list.filter(
        (w) =>
          w.name.toLowerCase().includes(q) ||
          (w.mobile_number && w.mobile_number.includes(q))
      );
    }

    list.sort((a, b) => {
      const cmp = a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
      return dailyWorkerSortOrder === "asc" ? cmp : -cmp;
    });

    return list;
  }, [dailyWorkers, dailyWorkerSearch, dailyWorkerSortOrder]);

  // Alphabetical all workers for dropdowns
  const sortedAllWorkers = useMemo(() => {
    const map = new Map<number, DailyWorker>();
    allWorkers.forEach((w) => map.set(w.id, w));
    dailyWorkers.forEach((w) => map.set(w.id, w));
    return Array.from(map.values()).sort((a, b) =>
      a.name.localeCompare(b.name, undefined, { sensitivity: "base" })
    );
  }, [allWorkers, dailyWorkers]);

  // History state
  const [historyEntries, setHistoryEntries] = useState<WorkerAttendanceRecord[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyPage, setHistoryPage] = useState(1);
  const [historyLimit, setHistoryLimit] = useState("25");
  const [historyMonth, setHistoryMonth] = useState<string>("all");
  const [historyYear, setHistoryYear] = useState<string>("all");
  const [historyTotalPages, setHistoryTotalPages] = useState(1);
  const [activeTab, setActiveTab] = useState("gate-entry");
  const historyFetched = useRef(false);

  // Use Global Search Store
  const searchTerm = useSearchStore((state) => state.searchTerm);

  // Dialog states
  const [isAddWorkerOpen, setIsAddWorkerOpen] = useState(false);
  const [newWorkerName, setNewWorkerName] = useState("");
  const [newWorkerPhone, setNewWorkerPhone] = useState("");
  const [newWorkerType, setNewWorkerType] = useState<string>("HDC");

  const [editWorkerObj, setEditWorkerObj] = useState<DailyWorker | null>(null);
  const [isEditWorkerOpen, setIsEditWorkerOpen] = useState(false);
  const [editWorkerName, setEditWorkerName] = useState("");
  const [editWorkerPhone, setEditWorkerPhone] = useState("");
  const [editWorkerType, setEditWorkerType] = useState<string>("HDC");

  // Delete Confirm Dialog state
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [deleteConfig, setDeleteConfig] = useState<{ title: string; desc: string; onConfirm: () => void } | null>(null);

  // History Popup Edit state
  const [isEditHistoryOpen, setIsEditHistoryOpen] = useState(false);
  const [editingHistoryId, setEditingHistoryId] = useState<number | null>(null);
  const [editHistoryDate, setEditHistoryDate] = useState("");
  const [editHistoryClockIn, setEditHistoryClockIn] = useState("");
  const [editHistoryClockOut, setEditHistoryClockOut] = useState("");
  const [editHistoryWorkerName, setEditHistoryWorkerName] = useState("");
  const [editHistoryWorkerPhone, setEditHistoryWorkerPhone] = useState("");
  const [editHistoryIsNightShift, setEditHistoryIsNightShift] = useState(false);

  // Backfill / Book Record Dialog state
  const [isBackfillOpen, setIsBackfillOpen] = useState(false);
  const [backfillWorkerId, setBackfillWorkerId] = useState<string>("");
  const [backfillWorkerName, setBackfillWorkerName] = useState<string>("");
  const [backfillWorkerPhone, setBackfillWorkerPhone] = useState<string>("");
  const [backfillEntries, setBackfillEntries] = useState<
    Array<{ id: string; date: string; clock_in_time: string; clock_out_time: string; is_night_shift?: boolean }>
  >([]);

  // Export Dialog state
  const [isExportOpen, setIsExportOpen] = useState(false);
  const currentMonthNum = String(new Date().getMonth() + 1);
  const currentYearNum = String(new Date().getFullYear());
  const [exportMonth, setExportMonth] = useState<string>(currentMonthNum);
  const [exportYear, setExportYear] = useState<string>(currentYearNum);
  const [exportWorkerId, setExportWorkerId] = useState<string>("all");
  const [exportLoading, setExportLoading] = useState(false);

  // Monthly Summary (OT & Half Days) Dialog state
  const [isSummaryExportOpen, setIsSummaryExportOpen] = useState(false);
  const [summaryMonth, setSummaryMonth] = useState<string>(currentMonthNum);
  const [summaryYear, setSummaryYear] = useState<string>(currentYearNum);
  const [summaryWorkerId, setSummaryWorkerId] = useState<string>("all");
  const [summaryLoading, setSummaryLoading] = useState(false);


  const fetchData = async (showLoader = false) => {
    try {
      if (showLoader) setLoading(true);
      const [workersRes, entriesRes, allWorkersRes] = await Promise.all([
        DailyWagerService.getDailyWorkers(),
        DailyWagerService.getTodayEntries(),
        DailyWagerService.getAllWorkers().catch(() => ({ workers: [] })),
      ]);
      setDailyWorkers(workersRes.workers);
      setTodayEntries(entriesRes.entries);
      setAllWorkers(allWorkersRes.workers || []);
      dataFetched.current = true;
    } catch (error) {
      toast.error("Failed to fetch daily wager data.");
    } finally {
      if (showLoader) setLoading(false);
    }
  };

  const fetchHistory = async (
    page: number,
    limit: string,
    search: string,
    showLoader = true,
    month = historyMonth,
    year = historyYear
  ) => {
    try {
      if (showLoader && !historyFetched.current) setHistoryLoading(true);
      const res = await DailyWagerService.getHistory(page, limit, search, month, year);
      setHistoryEntries(res.entries);

      const parsedLimit = limit === "All" ? res.total : parseInt(limit);
      setHistoryTotalPages(Math.ceil(res.total / parsedLimit) || 1);
      setHistoryPage(res.page);
      historyFetched.current = true;
    } catch (error) {
      toast.error("Failed to fetch history.");
    } finally {
      setHistoryLoading(false);
    }
  };

  useEffect(() => {
    if (!dataFetched.current) {
      fetchData(true);
    }
  }, []);

  // Handle history tab click or filter changes
  useEffect(() => {
    if (activeTab === "history") {
      const timeout = setTimeout(() => {
        // Silently fetch on subsequent visits to prevent flashing reload animation
        fetchHistory(1, historyLimit, searchTerm, !historyFetched.current, historyMonth, historyYear);
      }, 300);
      return () => clearTimeout(timeout);
    }
  }, [activeTab, historyLimit, searchTerm, historyMonth, historyYear]);

  const handlePhoneChange = (e: React.ChangeEvent<HTMLInputElement>, setter: any) => {
    const val = e.target.value.replace(/\D/g, "").slice(0, 10);
    setter(val);
  };

  const validateForm = (name: string, phone: string) => {
    if (!name || !phone) {
      toast.error("Name and Phone Number are required.");
      return false;
    }
    if (phone.length !== 10) {
      toast.error("Phone number must be exactly 10 digits.");
      return false;
    }
    return true;
  };

  const handleClockInNow = async () => {
    if (!validateForm(newWorkerName, newWorkerPhone)) return;
    if (submitting) return;
    setSubmitting(true);
    setIsAddWorkerOpen(false);
    resetForm();
    try {
      await DailyWagerService.clockIn({
        name: newWorkerName,
        mobile_number: newWorkerPhone,
        worker_type: newWorkerType,
      });
      toast.success("Clocked in successfully.");
      fetchData(false); // background sync
    } catch (error: any) {
      toast.error(error.body?.message || "Failed to clock in worker.");
      fetchData(false);
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddToDaily = async () => {
    if (!validateForm(newWorkerName, newWorkerPhone)) return;
    if (submitting) return;
    const tempWorker: DailyWorker = {
      id: -Date.now(),
      name: newWorkerName,
      mobile_number: newWorkerPhone,
      is_daily: true,
      worker_type: newWorkerType,
    };
    // Optimistic: add card immediately
    setDailyWorkers(prev => [...prev, tempWorker]);
    setIsAddWorkerOpen(false);
    resetForm();
    setSubmitting(true);
    try {
      const res = await DailyWagerService.addWorker({
        name: newWorkerName,
        mobile_number: newWorkerPhone,
        add_to_daily: true,
        worker_type: newWorkerType,
      });
      toast.success("Added to Daily Workers.");
      fetchData(false); // reconcile with real ID from server
    } catch (error: any) {
      toast.error(error.body?.message || "Failed to add daily worker.");
      setDailyWorkers(prev => prev.filter(w => w.id !== tempWorker.id));
    } finally {
      setSubmitting(false);
    }
  };

  const handleDailyWorkerClockIn = async (workerId: number) => {
    if (submitting) return;
    // Optimistic: add a temp entry to todayEntries immediately
    const worker = dailyWorkers.find(w => w.id === workerId);
    const tempEntry: WorkerAttendanceRecord = {
      id: -Date.now(),
      worker_id: workerId,
      worker_name: worker?.name || "",
      mobile_number: worker?.mobile_number || "",
      is_daily: true,
      date: new Date().toISOString().substring(0, 10),
      clock_in: new Date().toISOString(),
      clock_out: null,
    };
    setTodayEntries(prev => [...prev, tempEntry]);
    setSubmitting(true);
    try {
      await DailyWagerService.clockIn({ worker_id: workerId });
      toast.success("Worker clocked in.");
      fetchData(false); // background reconcile
    } catch (error: any) {
      toast.error(error.body?.message || "Failed to clock in worker.");
      setTodayEntries(prev => prev.filter(e => e.id !== tempEntry.id));
    } finally {
      setSubmitting(false);
    }
  };

  const handleClockOut = async (attendanceId: number) => {
    if (submitting) return;
    // Optimistic: remove from today entries immediately
    setTodayEntries(prev => prev.filter(e => e.id !== attendanceId));
    setSubmitting(true);
    try {
      await DailyWagerService.clockOut(attendanceId);
      toast.success("Worker clocked out.");
      fetchData(false); // background sync
      if (activeTab === "history" && historyFetched.current) {
        fetchHistory(historyPage, historyLimit, searchTerm, false);
      }
    } catch (error: any) {
      toast.error(error.body?.message || "Failed to clock out worker.");
      fetchData(false); // restore on failure
    } finally {
      setSubmitting(false);
    }
  };

  const confirmDeleteAction = (title: string, desc: string, onConfirm: () => void) => {
    setDeleteConfig({ title, desc, onConfirm });
    setIsDeleteOpen(true);
  };

  const handleDeleteWorker = (workerId: number) => {
    confirmDeleteAction(
      "Remove from Daily",
      "This will remove the worker from the daily grid. Their today's active entry will remain.",
      async () => {
        // Optimistic: remove card immediately
        setDailyWorkers(prev => prev.filter(w => w.id !== workerId));
        try {
          await DailyWagerService.deleteWorker(workerId);
          toast.success("Worker removed from daily.");
        } catch (error) {
          toast.error("Failed to remove worker.");
          fetchData(false); // restore on failure
        }
      }
    );
  };

  const handleDeleteHistory = (attendanceId: number) => {
    confirmDeleteAction(
      "Delete Record",
      "Are you sure you want to permanently delete this attendance record?",
      async () => {
        // Optimistic: remove row immediately
        setHistoryEntries(prev => prev.filter(e => e.id !== attendanceId));
        try {
          await DailyWagerService.deleteHistory(attendanceId);
          toast.success("Record deleted.");
          fetchHistory(historyPage, historyLimit, searchTerm, false);
        } catch (error) {
          toast.error("Failed to delete record.");
          fetchHistory(historyPage, historyLimit, searchTerm, false); // restore
        }
      }
    );
  };

  const handleEditWorkerSubmit = async () => {
    if (!editWorkerObj || !validateForm(editWorkerName, editWorkerPhone)) return;
    try {
      await DailyWagerService.editWorker(editWorkerObj.id, {
        name: editWorkerName,
        mobile_number: editWorkerPhone,
        worker_type: editWorkerType,
      });
      toast.success("Worker updated.");
      setIsEditWorkerOpen(false);
      fetchData(false);
      if (activeTab === "history" && historyFetched.current) fetchHistory(historyPage, historyLimit, searchTerm, false);
    } catch (error) {
      toast.error("Failed to update worker.");
    }
  };

  const openHistoryEditPopup = (entry: WorkerAttendanceRecord) => {
    setEditingHistoryId(entry.id);

    // Date (YYYY-MM-DD)
    let dateVal = "";
    if (entry.date) {
      dateVal = entry.date.split("T")[0];
    } else if (entry.clock_in) {
      dateVal = entry.clock_in.substring(0, 10);
    }
    setEditHistoryDate(dateVal);

    // Extract time-only (HH:MM) from datetime or time strings
    const extractHHMM = (val: string | null | undefined) => {
      if (!val) return "";
      const str = String(val).trim();
      if (/^\d{1,2}:\d{2}/.test(str) && !str.includes("T") && !str.includes("-")) {
        return str.substring(0, 5);
      }
      if (str.includes("T")) {
        return str.split("T")[1]?.substring(0, 5) || "";
      }
      if (str.includes(" ")) {
        return str.split(" ")[1]?.substring(0, 5) || "";
      }
      return "";
    };

    const inHHMM = extractHHMM(entry.clock_in);
    const outHHMM = extractHHMM(entry.clock_out);
    setEditHistoryClockIn(inHHMM);
    setEditHistoryClockOut(outHHMM);

    let isNight = Boolean(entry.is_night_shift);
    if (!isNight && inHHMM && outHHMM) {
      const [h1] = inHHMM.split(":").map(Number);
      const [h2] = outHHMM.split(":").map(Number);
      if (h2 < h1 || h1 >= 18) {
        isNight = true;
      }
    }
    setEditHistoryIsNightShift(isNight);

    // Worker info
    setEditHistoryWorkerName(entry.worker_name || "");
    setEditHistoryWorkerPhone(entry.mobile_number || "");

    setIsEditHistoryOpen(true);
  };

  const handleHistoryEditSubmit = async () => {
    if (!editingHistoryId || submitting) return;
    if (!editHistoryWorkerName.trim()) { toast.error("Name is required."); return; }
    if (editHistoryWorkerPhone && editHistoryWorkerPhone.length !== 10) { toast.error("Phone must be 10 digits."); return; }
    try {
      setSubmitting(true);
      const editCalc = calculateRowGross(editHistoryClockIn, editHistoryClockOut, editHistoryIsNightShift);
      await DailyWagerService.editHistory(editingHistoryId, {
        date: editHistoryDate || undefined,
        clock_in_time: editHistoryClockIn || undefined,
        clock_out_time: editHistoryClockOut || undefined,
        worker_name: editHistoryWorkerName || undefined,
        mobile_number: editHistoryWorkerPhone || undefined,
        is_night_shift: editCalc.isNight,
      });
      toast.success("Record updated.");
      setIsEditHistoryOpen(false);
      fetchHistory(historyPage, historyLimit, searchTerm, false);
    } catch (error) {
      toast.error("Failed to update record.");
    } finally {
      setSubmitting(false);
    }
  };

  const resetForm = () => {
    setNewWorkerName("");
    setNewWorkerPhone("");
    setNewWorkerType("HDC");
  };

  const openEditWorker = (id: number, name: string, phone: string, worker_type?: string) => {
    const wType = worker_type || "HDC";
    setEditWorkerObj({ id, name, mobile_number: phone, is_daily: false, worker_type: wType });
    setEditWorkerName(name);
    setEditWorkerPhone(phone);
    setEditWorkerType(wType);
    setIsEditWorkerOpen(true);
  };

  const safeParseDate = (dateVal: string | Date | null | undefined): Date | null => {
    if (!dateVal) return null;
    if (dateVal instanceof Date) {
      return isNaN(dateVal.getTime()) ? null : dateVal;
    }
    const str = String(dateVal).trim();
    if (!str || str === "null" || str === "undefined" || str === "--" || str === "None" || str === "N/A") {
      return null;
    }

    // If time-only string like "10:30" or "10:30:00" or "10:30 AM"
    const timeMatch = str.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\s*(AM|PM))?$/i);
    if (timeMatch) {
      const today = new Date();
      let hours = parseInt(timeMatch[1], 10);
      const minutes = parseInt(timeMatch[2], 10);
      const modifier = timeMatch[4]?.toUpperCase();
      if (modifier === "PM" && hours < 12) hours += 12;
      if (modifier === "AM" && hours === 12) hours = 0;
      today.setHours(hours, minutes, 0, 0);
      return isNaN(today.getTime()) ? null : today;
    }

    // If DD-MM-YYYY or DD/MM/YYYY format
    if (/^\d{1,2}[-/]\d{1,2}[-/]\d{4}/.test(str)) {
      const parts = str.split(/[-/]/).map(Number);
      if (parts.length >= 3) {
        const parsed = new Date(parts[2], parts[1] - 1, parts[0]);
        if (!isNaN(parsed.getTime())) return parsed;
      }
    }

    // Normalize space-separated datetimes e.g. "2026-10-14 10:30:00"
    const normalized = str.includes(" ") && !str.includes("T") ? str.replace(" ", "T") : str;
    const d1 = new Date(normalized);
    if (!isNaN(d1.getTime())) return d1;

    const d2 = new Date(str);
    if (!isNaN(d2.getTime())) return d2;

    return null;
  };

  const formatTime = (dateStr: string | null | undefined) => {
    if (!dateStr) return "--";
    const str = String(dateStr).trim();
    if (!str || str === "null" || str === "undefined" || str === "--" || str === "None") return "--";
    if (/^\d{1,2}:\d{2}\s*(AM|PM)$/i.test(str)) {
      return str;
    }
    try {
      const d = safeParseDate(str);
      if (!d || !isValid(d)) return "--";
      return format(d, "hh:mm a");
    } catch {
      return "--";
    }
  };

  const formatDate = (dateStr: string | null | undefined) => {
    if (!dateStr) return "--";
    const str = String(dateStr).trim();
    if (!str || str === "null" || str === "undefined" || str === "--" || str === "None") return "--";
    try {
      const d = safeParseDate(str);
      if (!d || !isValid(d)) return "--";
      return format(d, "MMM dd, yyyy");
    } catch {
      return "--";
    }
  };

  const getGrossHours = (clockIn: string | null | undefined, clockOut: string | null | undefined): { text: string; isNight: boolean } => {
    if (!clockIn || !clockOut) return { text: "--", isNight: false };
    try {
      const inDate = safeParseDate(clockIn);
      const outDate = safeParseDate(clockOut);
      if (!inDate || !outDate || !isValid(inDate) || !isValid(outDate)) return { text: "--", isNight: false };
      let mins = differenceInMinutes(outDate, inDate);
      let isNight = false;
      if (mins < 0 && mins > -1440) {
        // Cross-midnight night shift stored with same calendar date
        mins += 24 * 60;
        isNight = true;
      } else if (
        outDate.getDate() !== inDate.getDate() ||
        (inDate.getHours() >= 18 && outDate.getHours() <= 10)
      ) {
        isNight = true;
      }
      if (mins <= 0) return { text: "--", isNight: false };
      const hrs = Math.floor(mins / 60);
      const rmins = mins % 60;
      return {
        text: `${hrs}h ${mins}m`,
        isNight,
      };
    } catch {
      return { text: "--", isNight: false };
    }
  };

  const isWorkerClockedIn = (workerId: number) => {
    return todayEntries.some(entry => entry.worker_id === workerId);
  };

  const renderPaginationRange = () => {
    const pages = [];
    const maxVisible = 5;

    if (historyTotalPages <= maxVisible) {
      for (let i = 1; i <= historyTotalPages; i++) pages.push(i);
    } else {
      pages.push(1);

      if (historyPage > 3) {
        pages.push("...");
      }

      const start = Math.max(2, historyPage - 1);
      const end = Math.min(historyTotalPages - 1, historyPage + 1);

      for (let i = start; i <= end; i++) pages.push(i);

      if (historyPage < historyTotalPages - 2) {
        pages.push("...");
      }

      pages.push(historyTotalPages);
    }

    return pages.map((p, idx) => (
      p === "..." ? (
        <span key={`ellipsis-${idx}`} className="px-2 text-muted-foreground">...</span>
      ) : (
        <Button
          key={p}
          variant={historyPage === p ? "default" : "outline"}
          size="sm"
          className={historyPage === p ? "bg-emerald-600 hover:bg-emerald-700" : ""}
          onClick={() => fetchHistory(p as number, historyLimit, searchTerm)}
          disabled={submitting}
        >
          {p}
        </Button>
      )
    ));
  };

  const openBackfillDialog = (worker?: DailyWorker) => {
    const todayStr = format(new Date(), "yyyy-MM-dd");
    if (worker) {
      setBackfillWorkerId(String(worker.id));
      setBackfillWorkerName(worker.name);
      setBackfillWorkerPhone(worker.mobile_number || "");
    } else {
      setBackfillWorkerId("");
      setBackfillWorkerName("");
      setBackfillWorkerPhone("");
    }
    setBackfillEntries([
      {
        id: `entry-${Date.now()}`,
        date: todayStr,
        clock_in_time: "10:00",
        clock_out_time: "19:00",
      },
    ]);
    setIsBackfillOpen(true);
  };

  const handleSelectBackfillWorker = (val: string) => {
    setBackfillWorkerId(val);
    if (val === "new") {
      setBackfillWorkerName("");
      setBackfillWorkerPhone("");
    } else {
      const found = allWorkers.find((w) => String(w.id) === val);
      if (found) {
        setBackfillWorkerName(found.name);
        setBackfillWorkerPhone(found.mobile_number || "");
      }
    }
  };

  const handleAddNextDay = () => {
    const lastEntry = backfillEntries[backfillEntries.length - 1];
    let nextDate = format(new Date(), "yyyy-MM-dd");
    let nextIn = "09:30";
    let nextOut = "19:00";
    let nextIsNight = false;

    if (lastEntry) {
      nextDate = addOneDay(lastEntry.date);
      nextIn = lastEntry.clock_in_time || "09:30";
      nextOut = lastEntry.clock_out_time || "19:00";
      nextIsNight = Boolean(lastEntry.is_night_shift);
    }

    setBackfillEntries((prev) => [
      ...prev,
      {
        id: `entry-${Date.now()}-${Math.random()}`,
        date: nextDate,
        clock_in_time: nextIn,
        clock_out_time: nextOut,
        is_night_shift: nextIsNight,
      },
    ]);
  };

  const handleApplyNightShiftPreset = () => {
    const lastEntry = backfillEntries[backfillEntries.length - 1];
    if (lastEntry && (!lastEntry.clock_in_time || lastEntry.clock_in_time === "10:00" || lastEntry.clock_in_time === "09:30")) {
      setBackfillEntries((prev) =>
        prev.map((e, idx) =>
          idx === prev.length - 1
            ? { ...e, clock_in_time: "19:00", clock_out_time: "04:00", is_night_shift: true }
            : e
        )
      );
      toast.success("Applied Night Shift (19:00 - 04:00) to current row.");
    } else {
      const nextDate = lastEntry ? addOneDay(lastEntry.date) : format(new Date(), "yyyy-MM-dd");
      setBackfillEntries((prev) => [
        ...prev,
        {
          id: `entry-${Date.now()}-${Math.random()}`,
          date: nextDate,
          clock_in_time: "19:00",
          clock_out_time: "04:00",
          is_night_shift: true,
        },
      ]);
      toast.success("Added Night Shift (19:00 - 04:00, 9h gross).");
    }
  };

  const handleAddBlankRow = () => {
    setBackfillEntries((prev) => [
      ...prev,
      {
        id: `entry-${Date.now()}-${Math.random()}`,
        date: format(new Date(), "yyyy-MM-dd"),
        clock_in_time: "09:30",
        clock_out_time: "19:00",
        is_night_shift: false,
      },
    ]);
  };

  const removeBackfillEntry = (id: string) => {
    setBackfillEntries((prev) => prev.filter((e) => e.id !== id));
  };

  const updateBackfillEntry = (
    id: string,
    field: "date" | "clock_in_time" | "clock_out_time" | "is_night_shift",
    val: any
  ) => {
    setBackfillEntries((prev) =>
      prev.map((e) => {
        if (e.id !== id) return e;
        const updated = { ...e, [field]: val };
        // Auto-detect night shift when times are updated
        if (field === "clock_in_time" || field === "clock_out_time") {
          const calc = calculateRowGross(updated.clock_in_time, updated.clock_out_time);
          if (calc.isNight) {
            updated.is_night_shift = true;
          }
        }
        return updated;
      })
    );
  };

  const totalBackfillHours = useMemo(() => {
    let totalMins = 0;
    backfillEntries.forEach((e) => {
      if (e.clock_in_time && e.clock_out_time) {
        const res = calculateRowGross(e.clock_in_time, e.clock_out_time, e.is_night_shift);
        totalMins += Math.round(res.hours * 60);
      }
    });
    return (totalMins / 60).toFixed(1);
  }, [backfillEntries]);

  const handleBackfillSubmit = async (continueNextWorker: boolean = false) => {
    if (submitting) return;

    let finalWorkerId: number | undefined = undefined;
    if (backfillWorkerId && backfillWorkerId !== "new") {
      finalWorkerId = parseInt(backfillWorkerId);
    }

    if (!finalWorkerId && (!backfillWorkerName.trim() || !backfillWorkerPhone.trim())) {
      toast.error("Please select a worker or enter worker name and phone number.");
      return;
    }
    if (!finalWorkerId && backfillWorkerPhone && backfillWorkerPhone.length !== 10) {
      toast.error("Phone number must be exactly 10 digits.");
      return;
    }

    if (backfillEntries.length === 0) {
      toast.error("Please add at least one attendance entry.");
      return;
    }

    for (let i = 0; i < backfillEntries.length; i++) {
      const e = backfillEntries[i];
      if (!e.date) {
        toast.error(`Entry #${i + 1} is missing a date.`);
        return;
      }
      if (!e.clock_in_time) {
        toast.error(`Entry #${i + 1} (${e.date}) is missing Clock-In time.`);
        return;
      }
    }

    setSubmitting(true);
    try {
      const payload: BatchAttendancePayload = {
        worker_id: finalWorkerId,
        name: !finalWorkerId ? backfillWorkerName.trim() : undefined,
        mobile_number: !finalWorkerId ? backfillWorkerPhone.trim() : undefined,
        entries: backfillEntries.map((e) => {
          const rowCalc = calculateRowGross(e.clock_in_time, e.clock_out_time, e.is_night_shift);
          return {
            date: e.date,
            clock_in_time: e.clock_in_time,
            clock_out_time: e.clock_out_time || undefined,
            is_night_shift: rowCalc.isNight,
          };
        }),
      };

      const res = await DailyWagerService.batchAttendance(payload as any);
      toast.success(res.message || "Attendance recorded successfully!");

      fetchData(false);
      if (activeTab === "history") {
        fetchHistory(1, historyLimit, searchTerm, false, historyMonth, historyYear);
      }

      if (continueNextWorker) {
        setBackfillWorkerId("");
        setBackfillWorkerName("");
        setBackfillWorkerPhone("");
        setBackfillEntries([
          {
            id: `entry-${Date.now()}`,
            date: format(new Date(), "yyyy-MM-dd"),
            clock_in_time: "10:00",
            clock_out_time: "19:00",
          },
        ]);
      } else {
        setIsBackfillOpen(false);
      }
    } catch (error: any) {
      toast.error(error.body?.message || "Failed to save attendance records.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleExportExcel = async () => {
    if (exportLoading) return;
    setExportLoading(true);
    try {
      const monthNum = parseInt(exportMonth);
      const yearNum = parseInt(exportYear);
      const workerIdParam = exportWorkerId !== "all" ? parseInt(exportWorkerId) : undefined;

      const res = await DailyWagerService.getMonthlyReport(monthNum, yearNum, workerIdParam);

      if (!res.entries || res.entries.length === 0) {
        toast.error(
          `No attendance records found for ${MONTHS.find((m) => m.value === exportMonth)?.label} ${exportYear}.`
        );
        setExportLoading(false);
        return;
      }

      const monthLabel = MONTHS.find((m) => m.value === exportMonth)?.label || exportMonth;

      // 1. Detailed sheet: row-by-row, pre-sorted worker by worker then date by date
      const detailRows = res.entries.map((entry, idx) => ({
        "Sr No": idx + 1,
        "Worker Name": entry.worker_name,
        "Mobile Number": entry.mobile_number || "--",
        "Worker Type": entry.is_daily ? "Daily Wager" : "Regular",
        "Date": entry.date,
        "Day": entry.day_of_week,
        "Shift Type": entry.shift_type || (entry.is_night_shift ? "Night Shift 🌙" : "Day Shift ☀️"),
        "Clock In": entry.clock_in_time,
        "Clock Out": entry.clock_out_time,
        "Gross Hours (Hrs)": entry.total_hours ?? 0,
        "Status": entry.status,
      }));

      // 2. Summary sheet: totals per worker
      const summaryRows = res.summary.map((s, idx) => ({
        "Sr No": idx + 1,
        "Worker Name": s.worker_name,
        "Mobile Number": s.mobile_number || "--",
        "Worker Type": s.is_daily ? "Daily Wager" : "Regular",
        "Total Days Present": s.total_days,
        "Total Hours Worked": s.total_hours,
        "Average Hours / Day": s.avg_hours_per_day,
      }));

      const wb = XLSX.utils.book_new();

      const wsDetail = XLSX.utils.json_to_sheet(detailRows);
      wsDetail["!cols"] = [
        { wch: 8 },
        { wch: 24 },
        { wch: 16 },
        { wch: 14 },
        { wch: 14 },
        { wch: 14 },
        { wch: 14 },
        { wch: 14 },
        { wch: 18 },
        { wch: 16 },
      ];
      XLSX.utils.book_append_sheet(wb, wsDetail, "Attendance Details");

      const wsSummary = XLSX.utils.json_to_sheet(summaryRows);
      wsSummary["!cols"] = [
        { wch: 8 },
        { wch: 24 },
        { wch: 16 },
        { wch: 14 },
        { wch: 20 },
        { wch: 20 },
        { wch: 20 },
      ];
      XLSX.utils.book_append_sheet(wb, wsSummary, "Monthly Summary");

      const fileName = `Worker_Attendance_${monthLabel}_${exportYear}.xlsx`;
      XLSX.writeFile(wb, fileName);

      toast.success(`Downloaded ${fileName} successfully!`);
      setIsExportOpen(false);
    } catch (error: any) {
      toast.error(error?.message || "Failed to generate Excel report.");
    } finally {
      setExportLoading(false);
    }
  };

  const handleExportMonthlySummary = async () => {
    if (summaryLoading) return;
    setSummaryLoading(true);
    try {
      const monthNum = parseInt(summaryMonth);
      const yearNum = parseInt(summaryYear);
      const workerIdParam = summaryWorkerId !== "all" ? parseInt(summaryWorkerId) : undefined;
      const monthLabel = MONTHS.find((m) => m.value === summaryMonth)?.label || summaryMonth;

      // 1. Try backend styled Excel download first (has green headers, yellow worker names, cream half days, light green overtime)
      try {
        const blob = await DailyWagerService.getDownloadMonthlySummaryExcel(monthNum, yearNum, workerIdParam);
        const downloadUrl = window.URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = downloadUrl;
        link.download = `Monthly_Worker_Summary_${monthLabel}_${yearNum}.xlsx`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        window.URL.revokeObjectURL(downloadUrl);
        toast.success(`Downloaded Monthly_Worker_Summary_${monthLabel}_${yearNum}.xlsx successfully!`);
        setIsSummaryExportOpen(false);
        return;
      } catch (err) {
        console.warn("Backend summary download failed, falling back to client-side generation...", err);
      }

      // 2. Client-side fallback using getMonthlyReport
      const res = await DailyWagerService.getMonthlyReport(monthNum, yearNum, workerIdParam);
      if (!res.entries || res.entries.length === 0) {
        toast.error(`No attendance records found for ${monthLabel} ${yearNum}.`);
        return;
      }

      // Group by worker and compute:
      // Half Days (<4:30 Hrs): count of days where 0 < hours < 4.5
      // Full Days: count of days where hours >= 4.5
      // Total Days Present: Full Days + (Half Days * 0.5)
      // Extra Hours (>8 Hrs): sum of (hours - 8.0) for hours > 8.0
      const workerMap: Record<string, {
        name: string;
        halfDays: number;
        fullDays: number;
        extraHours: number;
      }> = {};

      res.entries.forEach((e) => {
        const key = String(e.worker_id);
        if (!workerMap[key]) {
          workerMap[key] = {
            name: e.worker_name,
            halfDays: 0,
            fullDays: 0,
            extraHours: 0,
          };
        }
        const h = e.total_hours || 0;
        if (h > 0) {
          if (h < 4.5) {
            workerMap[key].halfDays += 1;
          } else {
            workerMap[key].fullDays += 1;
          }
          if (h > 8.0) {
            workerMap[key].extraHours += (h - 8.0);
          }
        }
      });

      const sortedWorkers = Object.values(workerMap).sort((a, b) => a.name.localeCompare(b.name));
      const summaryRows = sortedWorkers.map((w, idx) => ({
        "Sr No": idx + 1,
        "Worker Name": w.name,
        "Total Days Present": Number((w.fullDays + w.halfDays * 0.5).toFixed(1)),
        "Half Days (<4:30 Hrs)": w.halfDays,
        "Extra Hours (>8 Hrs)": Number(w.extraHours.toFixed(2)),
      }));

      const wb = XLSX.utils.book_new();
      const ws = XLSX.utils.json_to_sheet(summaryRows);
      ws["!cols"] = [
        { wch: 8 },
        { wch: 28 },
        { wch: 22 },
        { wch: 24 },
        { wch: 24 },
      ];
      XLSX.utils.book_append_sheet(wb, ws, "Monthly Summary");
      const fileName = `Monthly_Worker_Summary_${monthLabel}_${yearNum}.xlsx`;
      XLSX.writeFile(wb, fileName);
      toast.success(`Downloaded ${fileName} successfully!`);
      setIsSummaryExportOpen(false);
    } catch (error: any) {
      toast.error(error?.message || "Failed to generate monthly summary Excel.");
    } finally {
      setSummaryLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-background p-6">
      <div className="max-w-7xl mx-auto space-y-6">

        {/* Header Section */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold text-foreground">Security</h1>
            <p className="text-sm text-muted-foreground">Daily Wager & Attendance Portal</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              className="border-emerald-700 bg-emerald-50/70 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-500 dark:bg-emerald-950/40 dark:text-emerald-300 font-medium"
              onClick={() => setIsSummaryExportOpen(true)}
              disabled={submitting}
            >
              <FileSpreadsheet className="w-4 h-4 mr-2 text-emerald-700 dark:text-emerald-400" /> Export Monthly Summary
            </Button>

            <Button
              variant="outline"
              className="border-emerald-600 text-emerald-700 hover:bg-emerald-50 dark:border-emerald-500 dark:text-emerald-400 font-medium"
              onClick={() => setIsExportOpen(true)}
              disabled={submitting}
            >
              <FileSpreadsheet className="w-4 h-4 mr-2 text-emerald-600" /> Export Monthly Excel
            </Button>

            <Button
              variant="outline"
              className="border-indigo-600 text-indigo-700 hover:bg-indigo-50 dark:border-indigo-500 dark:text-indigo-400 font-medium"
              onClick={() => openBackfillDialog()}
              disabled={submitting}
            >
              <BookOpen className="w-4 h-4 mr-2 text-indigo-600" /> Book Record / Backfill
            </Button>

            <Dialog open={isAddWorkerOpen} onOpenChange={setIsAddWorkerOpen}>
              <DialogTrigger asChild>
                <Button className="bg-emerald-600 hover:bg-emerald-700 text-white" disabled={submitting}>
                  <Plus className="w-4 h-4 mr-2" /> Add Worker
                </Button>
              </DialogTrigger>
              <DialogContent className="sm:max-w-md">
                <DialogHeader>
                  <DialogTitle className="flex items-center gap-2">
                    <Clock className="w-5 h-5 text-emerald-600" />
                    Add Worker Entry
                  </DialogTitle>
                </DialogHeader>
              <div className="space-y-4 py-4">
                <div className="space-y-2">
                  <label className="text-sm font-medium">Full Name</label>
                  <Input
                    placeholder="e.g. Ramesh Kumar"
                    value={newWorkerName}
                    onChange={(e) => setNewWorkerName(e.target.value)}
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-medium">Phone Number</label>
                  <Input
                    placeholder="e.g. 9876543210"
                    value={newWorkerPhone}
                    onChange={(e) => handlePhoneChange(e, setNewWorkerPhone)}
                    maxLength={10}
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-medium">Worker Type</label>
                  <Select value={newWorkerType} onValueChange={setNewWorkerType}>
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Select worker type" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="HDC">HDC (Internal - Yellow in Excel)</SelectItem>
                      <SelectItem value="Contract">Contract (Agency / Third-party)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <p className="text-xs text-muted-foreground">
                  If this phone number already exists, the existing worker profile will be used.
                </p>
                <div className="flex flex-col gap-2 pt-2">
                  <Button
                    className="w-full bg-emerald-600 hover:bg-emerald-700 text-white"
                    onClick={handleClockInNow}
                    disabled={submitting}
                  >
                    {submitting ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Clock className="w-4 h-4 mr-2" />} Clock In Now
                  </Button>
                  <Button
                    variant="outline"
                    className="w-full text-indigo-600 border-indigo-200 bg-indigo-50 hover:bg-indigo-100"
                    onClick={handleAddToDaily}
                    disabled={submitting}
                  >
                    {submitting ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Plus className="w-4 h-4 mr-2" />} Add to Daily
                  </Button>
                </div>
                <p className="text-xs text-center text-muted-foreground mt-2">
                  Daily workers appear in a quick-access grid for one-tap clock-in.
                </p>
              </div>
            </DialogContent>
          </Dialog>
        </div>
      </div>

          {/* Edit Worker Dialog */}
          <Dialog open={isEditWorkerOpen} onOpenChange={setIsEditWorkerOpen}>
            <DialogContent className="sm:max-w-md">
              <DialogHeader>
                <DialogTitle>Edit Worker</DialogTitle>
              </DialogHeader>
              <div className="space-y-4 py-4">
                <div className="space-y-2">
                  <label className="text-sm font-medium">Full Name</label>
                  <Input
                    value={editWorkerName}
                    onChange={(e) => setEditWorkerName(e.target.value)}
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-medium">Phone Number</label>
                  <Input
                    value={editWorkerPhone}
                    onChange={(e) => handlePhoneChange(e, setEditWorkerPhone)}
                    maxLength={10}
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-medium">Worker Type</label>
                  <Select value={editWorkerType} onValueChange={setEditWorkerType}>
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Select worker type" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="HDC">HDC (Internal - Yellow in Excel)</SelectItem>
                      <SelectItem value="Contract">Contract (Agency / Third-party)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setIsEditWorkerOpen(false)} disabled={submitting}>Cancel</Button>
                <Button onClick={handleEditWorkerSubmit} disabled={submitting}>Save Changes</Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>

          {/* Delete Confirm Dialog */}
          <Dialog open={isDeleteOpen} onOpenChange={setIsDeleteOpen}>
            <DialogContent className="sm:max-w-md">
              <DialogHeader>
                <DialogTitle>{deleteConfig?.title}</DialogTitle>
              </DialogHeader>
              <div className="py-4 text-sm text-muted-foreground">
                {deleteConfig?.desc}
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setIsDeleteOpen(false)} disabled={submitting}>Cancel</Button>
                <Button
                  variant="destructive"
                  disabled={submitting}
                  onClick={async () => {
                    if (deleteConfig?.onConfirm) await deleteConfig.onConfirm();
                    setIsDeleteOpen(false);
                  }}
                >
                  Confirm Delete
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>

          {/* Backfill / Book Record Dialog (Root level: accessible across all tabs) */}
          <Dialog open={isBackfillOpen} onOpenChange={setIsBackfillOpen}>
            <DialogContent className="sm:max-w-2xl max-h-[90vh] flex flex-col">
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <BookOpen className="w-5 h-5 text-indigo-600" />
                  Book Record / Backfill Attendance
                </DialogTitle>
                <DialogDescription>
                  Easily fill in missing attendance from register books row-by-row. Click &quot;+ Continue Next Day&quot; to auto-advance dates.
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4 py-2 overflow-y-auto flex-1 pr-1">
                {/* Worker selection */}
                <div className="p-3 bg-muted/40 rounded-lg border space-y-3">
                  <div className="flex items-center justify-between">
                    <label className="text-sm font-semibold">Select Worker</label>
                    <span className="text-xs text-muted-foreground">Select existing or register new</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Select value={backfillWorkerId} onValueChange={handleSelectBackfillWorker}>
                        <SelectTrigger>
                          <SelectValue placeholder="Choose a worker..." />
                        </SelectTrigger>
                        <SelectContent className="max-h-60">
                          <SelectItem value="new">+ New / Other Worker</SelectItem>
                          {sortedAllWorkers.map((w) => (
                            <SelectItem key={w.id} value={String(w.id)}>
                              {w.name} [{w.worker_type || "HDC"}] {w.mobile_number ? `(${w.mobile_number})` : ""}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-1">
                      <Input
                        placeholder="Worker Name"
                        value={backfillWorkerName}
                        onChange={(e) => setBackfillWorkerName(e.target.value)}
                        disabled={Boolean(backfillWorkerId && backfillWorkerId !== "new")}
                      />
                    </div>
                  </div>

                  {(!backfillWorkerId || backfillWorkerId === "new") && (
                    <div className="space-y-1">
                      <label className="text-xs text-muted-foreground font-medium">Worker Phone (10 digits)</label>
                      <Input
                        placeholder="e.g. 9876543210"
                        value={backfillWorkerPhone}
                        onChange={(e) => handlePhoneChange(e, setBackfillWorkerPhone)}
                        maxLength={10}
                      />
                    </div>
                  )}
                </div>

                {/* Row-by-Row Entry Table */}
                <div className="space-y-2">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                    <label className="text-sm font-semibold flex items-center gap-1.5">
                      <CalendarDays className="w-4 h-4 text-emerald-600" /> Attendance Dates & Timings ({backfillEntries.length})
                    </label>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={handleAddBlankRow}
                        className="text-xs h-8"
                        disabled={submitting}
                      >
                        <Plus className="w-3.5 h-3.5 mr-1" /> Add Date
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={handleApplyNightShiftPreset}
                        className="text-xs h-8 border-purple-300 text-purple-700 hover:bg-purple-50 dark:border-purple-800 dark:text-purple-300 dark:hover:bg-purple-950/60 font-medium"
                        disabled={submitting}
                        title="Quick-set 7:00 PM to 4:00 AM (9 hrs, night shift)"
                      >
                        <Moon className="w-3.5 h-3.5 mr-1 text-purple-600" /> Night Shift (7pm - 4am)
                      </Button>
                      <Button
                        type="button"
                        variant="default"
                        size="sm"
                        onClick={handleAddNextDay}
                        className="text-xs h-8 bg-indigo-600 hover:bg-indigo-700 text-white font-medium"
                        disabled={submitting}
                      >
                        <PlusCircle className="w-3.5 h-3.5 mr-1" /> Continue Next Day (+1 Day)
                      </Button>
                    </div>
                  </div>

                  <div className="rounded-md border overflow-hidden">
                    <Table>
                      <TableHeader className="bg-muted/50">
                        <TableRow className="text-xs">
                          <TableHead className="w-8">#</TableHead>
                          <TableHead className="w-[135px]">DATE</TableHead>
                          <TableHead className="w-[110px]">IN TIME</TableHead>
                          <TableHead className="w-[115px]">OUT TIME</TableHead>
                          <TableHead className="w-[125px]">SHIFT TYPE</TableHead>
                          <TableHead className="w-[85px]">GROSS</TableHead>
                          <TableHead className="w-[40px] text-right"></TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {backfillEntries.map((row, idx) => {
                          const rowCalc = calculateRowGross(row.clock_in_time, row.clock_out_time, row.is_night_shift);
                          return (
                            <TableRow key={row.id}>
                              <TableCell className="text-xs text-muted-foreground font-mono">{idx + 1}</TableCell>
                              <TableCell>
                                <Input
                                  type="date"
                                  className="h-8 text-xs"
                                  value={row.date}
                                  onChange={(e) => updateBackfillEntry(row.id, "date", e.target.value)}
                                />
                              </TableCell>
                              <TableCell>
                                <Input
                                  type="time"
                                  className="h-8 text-xs font-mono"
                                  value={row.clock_in_time}
                                  onChange={(e) => updateBackfillEntry(row.id, "clock_in_time", e.target.value)}
                                />
                              </TableCell>
                              <TableCell>
                                <div className="space-y-0.5">
                                  <Input
                                    type="time"
                                    className="h-8 text-xs font-mono"
                                    value={row.clock_out_time}
                                    onChange={(e) => updateBackfillEntry(row.id, "clock_out_time", e.target.value)}
                                  />
                                  {rowCalc.isNight && (
                                    <span className="text-[10px] text-purple-600 dark:text-purple-400 font-semibold flex items-center leading-none">
                                      +1d (Next Morning)
                                    </span>
                                  )}
                                </div>
                              </TableCell>
                              <TableCell>
                                <Button
                                  type="button"
                                  variant={rowCalc.isNight ? "default" : "outline"}
                                  size="sm"
                                  className={`h-7 px-2 text-xs font-medium rounded-full ${
                                    rowCalc.isNight
                                      ? "bg-purple-600 hover:bg-purple-700 text-white"
                                      : "text-muted-foreground hover:bg-muted"
                                  }`}
                                  onClick={() =>
                                    updateBackfillEntry(row.id, "is_night_shift", !rowCalc.isNight)
                                  }
                                  title="Click to toggle Day / Night Shift (+1 Day)"
                                >
                                  {rowCalc.isNight ? (
                                    <>
                                      <Moon className="w-3 h-3 mr-1 text-purple-200" /> Night (+1d)
                                    </>
                                  ) : (
                                    <>
                                      <Sun className="w-3 h-3 mr-1 text-amber-500" /> Day Shift
                                    </>
                                  )}
                                </Button>
                              </TableCell>
                              <TableCell className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                                {rowCalc.text}
                              </TableCell>
                              <TableCell className="text-right">
                                {backfillEntries.length > 1 && (
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    className="h-7 w-7 text-red-500 hover:text-red-700 hover:bg-red-50"
                                    onClick={() => removeBackfillEntry(row.id)}
                                    title="Remove row"
                                  >
                                    <Trash className="w-3.5 h-3.5" />
                                  </Button>
                                )}
                              </TableCell>
                            </TableRow>
                          );
                        })}
                      </TableBody>
                    </Table>
                  </div>

                  {/* Live summary */}
                  <div className="flex flex-wrap items-center justify-between text-xs px-2.5 py-1.5 bg-muted/30 rounded border gap-2">
                    <span className="text-muted-foreground">Total Days: <strong className="text-foreground">{backfillEntries.length}</strong></span>
                    <span className="text-muted-foreground">
                      Night Shifts: <strong className="text-purple-600 dark:text-purple-400">{backfillEntries.filter(e => calculateRowGross(e.clock_in_time, e.clock_out_time, e.is_night_shift).isNight).length}</strong>
                    </span>
                    <span className="text-muted-foreground">Est. Total Working: <strong className="text-emerald-700 dark:text-emerald-400">{totalBackfillHours} hrs</strong></span>
                  </div>
                </div>
              </div>

              <DialogFooter className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-t pt-3 mt-2">
                <Button variant="outline" onClick={() => setIsBackfillOpen(false)} disabled={submitting}>
                  Cancel
                </Button>
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    className="text-indigo-600 border-indigo-200 hover:bg-indigo-50 font-medium"
                    onClick={() => handleBackfillSubmit(true)}
                    disabled={submitting}
                  >
                    {submitting ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : null} Save & Next Worker
                  </Button>
                  <Button
                    className="bg-emerald-600 hover:bg-emerald-700 text-white font-medium"
                    onClick={() => handleBackfillSubmit(false)}
                    disabled={submitting}
                  >
                    {submitting ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : <CheckCircle2 className="w-4 h-4 mr-1.5" />} Final Fill Up & Finish
                  </Button>
                </div>
              </DialogFooter>
            </DialogContent>
          </Dialog>

          {/* Export Monthly Excel Dialog (Root level: accessible across all tabs) */}
          <Dialog open={isExportOpen} onOpenChange={setIsExportOpen}>
            <DialogContent className="sm:max-w-md">
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <FileSpreadsheet className="w-5 h-5 text-emerald-600" />
                  Export Monthly Attendance Excel
                </DialogTitle>
                <DialogDescription>
                  Download a comprehensive multi-sheet Excel report with detailed daily entries and monthly worker summaries.
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4 py-4">
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-sm font-medium">Select Month</label>
                    <Select value={exportMonth} onValueChange={setExportMonth}>
                      <SelectTrigger>
                        <SelectValue placeholder="Month" />
                      </SelectTrigger>
                      <SelectContent>
                        {MONTHS.map((m) => (
                          <SelectItem key={m.value} value={m.value}>
                            {m.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-sm font-medium">Select Year</label>
                    <Select value={exportYear} onValueChange={setExportYear}>
                      <SelectTrigger>
                        <SelectValue placeholder="Year" />
                      </SelectTrigger>
                      <SelectContent>
                        {YEARS.map((y) => (
                          <SelectItem key={y} value={y}>
                            {y}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-sm font-medium">Worker Filter</label>
                  <Select value={exportWorkerId} onValueChange={setExportWorkerId}>
                    <SelectTrigger>
                      <SelectValue placeholder="All Workers" />
                    </SelectTrigger>
                    <SelectContent className="max-h-60">
                      <SelectItem value="all">All Workers (Row by Row)</SelectItem>
                      {sortedAllWorkers.map((w) => (
                        <SelectItem key={w.id} value={String(w.id)}>
                          {w.name} {w.mobile_number ? `(${w.mobile_number})` : ""}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-3 text-xs text-emerald-800 space-y-1 dark:bg-emerald-950/40 dark:border-emerald-800 dark:text-emerald-300">
                  <p className="font-semibold flex items-center gap-1">
                    <Download className="w-3.5 h-3.5" /> What will be exported:
                  </p>
                  <ul className="list-disc list-inside space-y-0.5 text-emerald-700 dark:text-emerald-400">
                    <li><strong>Sheet 1 (Attendance Details):</strong> All records row-by-row (Date, Day, In, Out, Total Hours, Status) grouped worker-by-worker</li>
                    <li><strong>Sheet 2 (Monthly Summary):</strong> Total days present, total hours worked, and average hours/day per worker</li>
                  </ul>
                </div>
              </div>

              <DialogFooter>
                <Button variant="outline" onClick={() => setIsExportOpen(false)} disabled={exportLoading}>
                  Cancel
                </Button>
                <Button
                  className="bg-emerald-600 hover:bg-emerald-700 text-white font-medium"
                  onClick={handleExportExcel}
                  disabled={exportLoading}
                >
                  {exportLoading ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Download className="w-4 h-4 mr-2" />} Download Excel (.xlsx)
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>

          {/* Export Monthly Summary Dialog (OT & Half Days format) */}
          <Dialog open={isSummaryExportOpen} onOpenChange={setIsSummaryExportOpen}>
            <DialogContent className="sm:max-w-md">
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2 text-emerald-800 dark:text-emerald-400">
                  <FileSpreadsheet className="w-5 h-5 text-emerald-600" />
                  Export Monthly Summary (OT & Half Days)
                </DialogTitle>
                <DialogDescription>
                  Download the formatted Monthly Worker Summary Excel with Total Days Present, Half Days (&lt;4:30 Hrs), and Extra Hours (&gt;8 Hrs).
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4 py-3">
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-sm font-medium">Select Month</label>
                    <Select value={summaryMonth} onValueChange={setSummaryMonth}>
                      <SelectTrigger>
                        <SelectValue placeholder="Month" />
                      </SelectTrigger>
                      <SelectContent>
                        {MONTHS.map((m) => (
                          <SelectItem key={m.value} value={m.value}>
                            {m.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-sm font-medium">Select Year</label>
                    <Select value={summaryYear} onValueChange={setSummaryYear}>
                      <SelectTrigger>
                        <SelectValue placeholder="Year" />
                      </SelectTrigger>
                      <SelectContent>
                        {YEARS.map((y) => (
                          <SelectItem key={y} value={y}>
                            {y}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-sm font-medium">Worker Filter</label>
                  <Select value={summaryWorkerId} onValueChange={setSummaryWorkerId}>
                    <SelectTrigger>
                      <SelectValue placeholder="All Workers" />
                    </SelectTrigger>
                    <SelectContent className="max-h-60">
                      <SelectItem value="all">All Workers (Row by Row)</SelectItem>
                      {sortedAllWorkers.map((w) => (
                        <SelectItem key={w.id} value={String(w.id)}>
                          {w.name} {w.mobile_number ? `(${w.mobile_number})` : ""}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="bg-emerald-50/80 border border-emerald-200 rounded-lg p-3 text-xs text-emerald-900 space-y-2 dark:bg-emerald-950/40 dark:border-emerald-800 dark:text-emerald-300">
                  <p className="font-semibold flex items-center gap-1.5 text-emerald-800 dark:text-emerald-300">
                    <Download className="w-3.5 h-3.5" /> Calculation & Colors Exported:
                  </p>
                  <ul className="space-y-1 text-emerald-800 dark:text-emerald-400">
                    <li>• <strong>Worker Name:</strong> Yellow highlighted</li>
                    <li>• <strong>Total Days Present:</strong> Full days (1.0) + Half days (0.5)</li>
                    <li>• <strong>Half Days (&lt;4:30 Hrs):</strong> Days with &lt; 4h 30m worked (highlighted)</li>
                    <li>• <strong>Extra Hours (&gt;8 Hrs):</strong> Overtime accumulated beyond 8 hours/day (green)</li>
                  </ul>
                </div>
              </div>

              <DialogFooter>
                <Button variant="outline" onClick={() => setIsSummaryExportOpen(false)} disabled={summaryLoading}>
                  Cancel
                </Button>
                <Button
                  className="bg-emerald-600 hover:bg-emerald-700 text-white font-medium"
                  onClick={handleExportMonthlySummary}
                  disabled={summaryLoading}
                >
                  {summaryLoading ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Download className="w-4 h-4 mr-2" />} Download Summary Excel (.xlsx)
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>

        <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
          <TabsList className="mb-4">
            <TabsTrigger value="gate-entry" disabled={submitting}>Today</TabsTrigger>
            <TabsTrigger value="history" disabled={submitting}>History</TabsTrigger>
          </TabsList>

          <TabsContent value="gate-entry" className="space-y-8">

            {/* Daily Workers Section */}
            <div>
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
                <div className="flex items-center gap-2">
                  <div className="p-1.5 bg-indigo-100 dark:bg-indigo-950/60 rounded-md">
                    <UserCheck className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="text-lg font-semibold">Daily Workers</h2>
                      <Badge variant="secondary" className="text-xs bg-indigo-50 text-indigo-700 border-indigo-100 dark:bg-indigo-950 dark:text-indigo-300">
                        {filteredSortedDailyWorkers.length}{dailyWorkerSearch ? ` of ${dailyWorkers.length}` : ""}
                      </Badge>
                    </div>
                    <p className="text-xs text-muted-foreground">Contract workers (sorted alphabetically) - Click to clock in</p>
                  </div>
                </div>

                {/* Search and Alphabetical Sort Bar */}
                <div className="flex items-center gap-2 w-full sm:w-auto">
                  <div className="relative flex-1 sm:w-72">
                    <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground pointer-events-none" />
                    <Input
                      type="text"
                      placeholder="Search 30+ workers by name or phone..."
                      className="pl-8 pr-8 h-9 text-xs"
                      value={dailyWorkerSearch}
                      onChange={(e) => setDailyWorkerSearch(e.target.value)}
                    />
                    {dailyWorkerSearch && (
                      <button
                        type="button"
                        onClick={() => setDailyWorkerSearch("")}
                        className="absolute right-2.5 top-2.5 text-xs text-muted-foreground hover:text-foreground h-4 w-4 flex items-center justify-center rounded-full hover:bg-muted"
                        title="Clear search"
                      >
                        ✕
                      </button>
                    )}
                  </div>

                  <Button
                    variant="outline"
                    size="sm"
                    className="h-9 px-3 text-xs font-medium gap-1.5 border-slate-200 dark:border-slate-800"
                    onClick={() => setDailyWorkerSortOrder((prev) => (prev === "asc" ? "desc" : "asc"))}
                    title={`Sort: ${dailyWorkerSortOrder === "asc" ? "A to Z (Click for Z to A)" : "Z to A (Click for A to Z)"}`}
                  >
                    <ArrowUpDown className="w-3.5 h-3.5 text-indigo-600" />
                    <span>{dailyWorkerSortOrder === "asc" ? "A → Z" : "Z → A"}</span>
                  </Button>
                </div>
              </div>

              {loading && dailyWorkers.length === 0 ? (
                <div className="flex justify-center p-8"><Loader2 className="w-6 h-6 animate-spin" /></div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
                  {filteredSortedDailyWorkers.map((worker) => {
                    const isClockedIn = isWorkerClockedIn(worker.id);
                    return (
                      <Card key={worker.id} className="border-emerald-100 hover:border-emerald-200 transition-colors relative group">
                        <div className="absolute top-2 right-2 flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity bg-white/80 dark:bg-slate-900/80 rounded-md backdrop-blur-sm z-10">
                          <Button variant="ghost" size="icon" className="h-6 w-6 text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50 dark:hover:bg-emerald-950/40" onClick={() => openBackfillDialog(worker)} title="Book / Backfill Record" disabled={submitting}>
                            <BookOpen className="h-3 w-3" />
                          </Button>
                          <Button variant="ghost" size="icon" className="h-6 w-6 text-indigo-500 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-950/40" onClick={() => openEditWorker(worker.id, worker.name, worker.mobile_number, worker.worker_type)} title="Edit Worker" disabled={submitting}>
                            <Edit className="h-3 w-3" />
                          </Button>
                          <Button variant="ghost" size="icon" className="h-6 w-6 text-red-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40" onClick={() => handleDeleteWorker(worker.id)} title="Remove from Daily" disabled={submitting}>
                            <Trash className="h-3 w-3" />
                          </Button>
                        </div>

                        <CardContent className="p-4 flex flex-col gap-3">
                          <div className="flex justify-between items-start">
                            <div className="flex items-center gap-2">
                              <div className="w-8 h-8 rounded-full bg-emerald-100 dark:bg-emerald-950 flex items-center justify-center text-emerald-700 dark:text-emerald-300 font-bold text-xs uppercase">
                                {worker.name.substring(0, 2)}
                              </div>
                              <div>
                                <div className="flex items-center gap-1.5">
                                  <div className="font-semibold text-sm truncate max-w-[110px]" title={worker.name}>{worker.name}</div>
                                  <Badge
                                    variant="outline"
                                    className={
                                      (worker.worker_type || "HDC") === "HDC"
                                        ? "text-[9px] bg-amber-50 text-amber-800 border-amber-300 font-semibold px-1 py-0 h-4"
                                        : "text-[9px] bg-slate-100 text-slate-700 border-slate-300 font-semibold px-1 py-0 h-4"
                                    }
                                  >
                                    {worker.worker_type || "HDC"}
                                  </Badge>
                                </div>
                                <div className="text-xs text-muted-foreground">{worker.mobile_number}</div>
                              </div>
                            </div>
                          </div>
                          {isClockedIn ? (
                            <Button
                              variant="outline"
                              size="sm"
                              disabled
                              className="w-full text-emerald-600 border-emerald-200 bg-emerald-50 dark:bg-emerald-950/40 dark:border-emerald-800"
                            >
                              <UserCheck className="w-4 h-4 mr-2" /> Clocked In
                            </Button>
                          ) : (
                            <Button
                              variant="outline"
                              size="sm"
                              className="w-full text-emerald-600 border-emerald-200 hover:bg-emerald-50 dark:border-emerald-800 dark:hover:bg-emerald-950/40"
                              onClick={() => handleDailyWorkerClockIn(worker.id)}
                              disabled={submitting}
                            >
                              {submitting ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Clock className="w-4 h-4 mr-2" />} Clock In
                            </Button>
                          )}
                        </CardContent>
                      </Card>
                    );
                  })}
                  {filteredSortedDailyWorkers.length === 0 && dailyWorkerSearch && (
                    <div className="col-span-full py-8 text-center space-y-2">
                      <p className="text-sm text-muted-foreground">
                        No workers found matching &ldquo;<span className="font-semibold text-foreground">{dailyWorkerSearch}</span>&rdquo;.
                      </p>
                      <Button variant="outline" size="sm" onClick={() => setDailyWorkerSearch("")}>
                        Clear Search
                      </Button>
                    </div>
                  )}
                  {dailyWorkers.length === 0 && !dailyWorkerSearch && (
                    <p className="text-sm text-muted-foreground col-span-full">No daily workers added yet.</p>
                  )}
                </div>
              )}
            </div>

            {/* Today's Gate Entry Section */}
            <div>
              <div className="flex items-center gap-2 mb-4">
                <div className="p-1.5 bg-emerald-100 rounded-md">
                  <Clock className="w-4 h-4 text-emerald-600" />
                </div>
                <div>
                  <h2 className="text-lg font-semibold">Workers Attendance</h2>
                  <p className="text-xs text-muted-foreground">
                    {format(new Date(), "EEEE, MMMM do yyyy")} - {todayEntries.length} active
                  </p>
                </div>
              </div>

              <Card>
                <Table>
                  <TableHeader className="bg-muted/50">
                    <TableRow>
                      <TableHead className="w-12">#</TableHead>
                      <TableHead>WORKER</TableHead>
                      <TableHead>PHONE</TableHead>
                      <TableHead>CLOCK IN</TableHead>
                      <TableHead>STATUS</TableHead>
                      <TableHead>ACTION</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {loading && todayEntries.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={6} className="text-center py-8">
                          <Loader2 className="w-6 h-6 animate-spin mx-auto" />
                        </TableCell>
                      </TableRow>
                    ) : todayEntries.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={6} className="text-center py-8 text-muted-foreground">
                          No active gate entries at the moment.
                        </TableCell>
                      </TableRow>
                    ) : (
                      todayEntries.map((entry, index) => (
                        <TableRow key={entry.id}>
                          <TableCell>{index + 1}</TableCell>
                          <TableCell>
                            <div className="flex items-center gap-2">
                              <div className="w-6 h-6 rounded-full bg-emerald-100 flex items-center justify-center text-emerald-700 font-bold text-[10px] uppercase">
                                {entry.worker_name.substring(0, 2)}
                              </div>
                              <span className="font-medium text-sm">{entry.worker_name}</span>
                              <Badge
                                variant="outline"
                                className={
                                  (entry.worker_type || "HDC") === "HDC"
                                    ? "text-[10px] bg-amber-50 text-amber-800 border-amber-300 font-medium px-1.5 py-0 h-4"
                                    : "text-[10px] bg-slate-100 text-slate-700 border-slate-300 font-medium px-1.5 py-0 h-4"
                                }
                              >
                                {entry.worker_type || "HDC"}
                              </Badge>
                              {entry.is_daily && (
                                <Badge variant="secondary" className="text-[10px] bg-indigo-50 text-indigo-600 border-indigo-100 px-1 py-0 h-4">DAILY</Badge>
                              )}
                            </div>
                          </TableCell>
                          <TableCell className="text-sm text-muted-foreground">{entry.mobile_number}</TableCell>
                          <TableCell className="font-medium">{formatTime(entry.clock_in)}</TableCell>
                          <TableCell>
                            <Badge variant="outline" className="text-emerald-600 border-emerald-200 bg-emerald-50">• IN</Badge>
                          </TableCell>
                          <TableCell>
                            <Button
                              variant="outline"
                              size="sm"
                              className="text-red-500 border-red-200 hover:bg-red-50"
                              onClick={() => handleClockOut(entry.id)}
                              disabled={submitting}
                            >
                              <Clock className="w-3 h-3 mr-1" /> Clock Out
                            </Button>
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </Card>
            </div>
          </TabsContent>

          <TabsContent value="history">
            <Card>
              <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div>
                  <CardTitle>Attendance History</CardTitle>
                  <CardDescription>
                    Completed worker entries. Filter by month, year, or search.
                  </CardDescription>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Select value={historyMonth} onValueChange={setHistoryMonth} disabled={submitting}>
                    <SelectTrigger className="w-[125px]">
                      <SelectValue placeholder="Month" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Months</SelectItem>
                      {MONTHS.map((m) => (
                        <SelectItem key={m.value} value={m.value}>
                          {m.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>

                  <Select value={historyYear} onValueChange={setHistoryYear} disabled={submitting}>
                    <SelectTrigger className="w-[95px]">
                      <SelectValue placeholder="Year" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Years</SelectItem>
                      {YEARS.map((y) => (
                        <SelectItem key={y} value={y}>
                          {y}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>

                  <Select value={historyLimit} onValueChange={setHistoryLimit} disabled={submitting}>
                    <SelectTrigger className="w-[85px]">
                      <SelectValue placeholder="Limit" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="25">25</SelectItem>
                      <SelectItem value="50">50</SelectItem>
                      <SelectItem value="75">75</SelectItem>
                      <SelectItem value="100">100</SelectItem>
                      <SelectItem value="All">All</SelectItem>
                    </SelectContent>
                  </Select>

                  <Button
                    variant="outline"
                    size="sm"
                    className="border-emerald-600 text-emerald-700 hover:bg-emerald-50 dark:border-emerald-500 dark:text-emerald-400 font-medium"
                    onClick={() => {
                      if (historyMonth !== "all") setExportMonth(historyMonth);
                      if (historyYear !== "all") setExportYear(historyYear);
                      setIsExportOpen(true);
                    }}
                    disabled={submitting}
                  >
                    <FileSpreadsheet className="w-4 h-4 mr-1.5 text-emerald-600" /> Export Excel
                  </Button>
                </div>
              </CardHeader>
              <CardContent>
                <div className="rounded-md border overflow-hidden">
                  <Table>
                    <TableHeader className="bg-muted/50">
                      <TableRow>
                        <TableHead>WORKER</TableHead>
                        <TableHead>PHONE</TableHead>
                        <TableHead>DATE</TableHead>
                        <TableHead>TIME IN</TableHead>
                        <TableHead>TIME OUT</TableHead>
                        <TableHead>GROSS HRS</TableHead>
                        <TableHead className="text-right">ACTION</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {historyLoading && !historyFetched.current ? (
                        <TableRow>
                          <TableCell colSpan={7} className="text-center py-8">
                            <Loader2 className="w-6 h-6 animate-spin mx-auto" />
                          </TableCell>
                        </TableRow>
                      ) : historyEntries.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={7} className="text-center py-8 text-muted-foreground">
                            No history records found.
                          </TableCell>
                        </TableRow>
                      ) : (
                        historyEntries.map((entry) => (
                          <TableRow key={entry.id}>
                            <TableCell>
                              <div className="flex items-center gap-2">
                                <span className="font-medium text-sm">{entry.worker_name}</span>
                                <Badge
                                  variant="outline"
                                  className={
                                    (entry.worker_type || "HDC") === "HDC"
                                      ? "text-[10px] bg-amber-50 text-amber-800 border-amber-300 font-medium px-1.5 py-0 h-4"
                                      : "text-[10px] bg-slate-100 text-slate-700 border-slate-300 font-medium px-1.5 py-0 h-4"
                                  }
                                >
                                  {entry.worker_type || "HDC"}
                                </Badge>
                                {entry.is_daily && (
                                  <Badge variant="secondary" className="text-[10px] bg-indigo-50 text-indigo-600 border-indigo-100 px-1 py-0 h-4">DAILY</Badge>
                                )}
                              </div>
                            </TableCell>
                            <TableCell className="text-sm text-muted-foreground">{entry.mobile_number}</TableCell>
                            <TableCell className="font-medium">{formatDate(entry.date || entry.clock_in)}</TableCell>
                            <TableCell className="text-muted-foreground text-sm">{formatTime(entry.clock_in)}</TableCell>
                            <TableCell className="text-muted-foreground text-sm">
                              <div className="flex items-center gap-1">
                                <span>{formatTime(entry.clock_out)}</span>
                                {(() => {
                                  const gross = getGrossHours(entry.clock_in, entry.clock_out);
                                  return (gross.isNight || entry.is_night_shift) ? (
                                    <span className="text-[10px] font-semibold text-purple-600 bg-purple-50 dark:bg-purple-950/60 dark:text-purple-300 px-1 rounded" title="Shift ended next morning (+1 day)">
                                      +1d
                                    </span>
                                  ) : null;
                                })()}
                              </div>
                            </TableCell>
                            <TableCell className="font-medium">
                              {(() => {
                                const gross = getGrossHours(entry.clock_in, entry.clock_out);
                                return (
                                  <div className="flex items-center gap-1.5">
                                    <span>{gross.text}</span>
                                    {gross.isNight && (
                                      <Badge variant="outline" className="text-[10px] bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950/50 dark:text-purple-300 dark:border-purple-800 px-1 py-0 h-4">
                                        <Moon className="w-2.5 h-2.5 mr-0.5 inline text-purple-600" /> Night
                                      </Badge>
                                    )}
                                  </div>
                                );
                              })()}
                            </TableCell>
                            <TableCell className="text-right">
                              <div className="flex items-center justify-end gap-1">
                                <Button variant="ghost" size="icon" className="h-8 w-8 text-indigo-500 hover:text-indigo-600 hover:bg-indigo-50" onClick={() => openHistoryEditPopup(entry)} title="Edit Attendance" disabled={submitting}>
                                  <Edit className="h-4 w-4" />
                                </Button>
                                <Button variant="ghost" size="icon" className="h-8 w-8 text-red-500 hover:text-red-600 hover:bg-red-50" onClick={() => handleDeleteHistory(entry.id)} title="Delete Record" disabled={submitting}>
                                  <Trash className="h-4 w-4" />
                                </Button>
                              </div>
                            </TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                </div>

                {/* Pagination Controls */}
                {historyEntries.length > 0 && historyLimit !== "All" && (
                  <div className="flex items-center justify-between mt-4">
                    <p className="text-sm text-muted-foreground">
                      Page {historyPage} of {historyTotalPages}
                    </p>
                    <div className="flex items-center gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={historyPage <= 1 || submitting}
                        onClick={() => fetchHistory(historyPage - 1, historyLimit, searchTerm, false)}
                      >
                        <ChevronLeft className="w-4 h-4 mr-1" /> Prev
                      </Button>

                      {renderPaginationRange()}

                      <Button
                        variant="outline"
                        size="sm"
                        disabled={historyPage >= historyTotalPages || submitting}
                        onClick={() => fetchHistory(historyPage + 1, historyLimit, searchTerm, false)}
                      >
                        Next <ChevronRight className="w-4 h-4 ml-1" />
                      </Button>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Edit History Popup Dialog */}
            <Dialog open={isEditHistoryOpen} onOpenChange={setIsEditHistoryOpen}>
              <DialogContent className="sm:max-w-md">
                <DialogHeader>
                  <DialogTitle className="flex items-center gap-2">
                    <Calendar className="w-5 h-5 text-indigo-600" />
                    Edit Attendance Record
                  </DialogTitle>
                </DialogHeader>
                <div className="space-y-4 py-4">
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <label className="text-sm font-medium">Worker Name</label>
                      <Input
                        placeholder="Full Name"
                        value={editHistoryWorkerName}
                        onChange={(e) => setEditHistoryWorkerName(e.target.value)}
                      />
                    </div>
                    <div className="space-y-2">
                      <label className="text-sm font-medium">Phone Number</label>
                      <Input
                        placeholder="10-digit number"
                        value={editHistoryWorkerPhone}
                        onChange={(e) => handlePhoneChange(e, setEditHistoryWorkerPhone)}
                        maxLength={10}
                      />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <label className="text-sm font-medium">Date</label>
                    <Input
                      type="date"
                      value={editHistoryDate}
                      onChange={(e) => setEditHistoryDate(e.target.value)}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <label className="text-sm font-medium">Clock In Time</label>
                      <Input
                        type="time"
                        value={editHistoryClockIn}
                        onChange={(e) => setEditHistoryClockIn(e.target.value)}
                      />
                    </div>
                    <div className="space-y-2">
                      <label className="text-sm font-medium">Clock Out Time</label>
                      <Input
                        type="time"
                        value={editHistoryClockOut}
                        onChange={(e) => setEditHistoryClockOut(e.target.value)}
                      />
                    </div>
                  </div>

                  {/* Night Shift Indicator & Gross Preview */}
                  {(() => {
                    const preview = calculateRowGross(editHistoryClockIn, editHistoryClockOut, editHistoryIsNightShift);
                    return (
                      <div className="p-3 bg-muted/40 rounded-lg border space-y-2">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-1.5">
                            <Moon className="w-4 h-4 text-purple-600" />
                            <div>
                              <p className="text-xs font-semibold">Night Shift (Overnight)</p>
                              <p className="text-[11px] text-muted-foreground">Ends next morning (+1 day)</p>
                            </div>
                          </div>
                          <Button
                            type="button"
                            variant={preview.isNight ? "default" : "outline"}
                            size="sm"
                            className={`h-7 px-2 text-xs rounded-full font-medium ${
                              preview.isNight ? "bg-purple-600 hover:bg-purple-700 text-white" : ""
                            }`}
                            onClick={() => setEditHistoryIsNightShift(!preview.isNight)}
                          >
                            {preview.isNight ? "🌙 Night (+1d)" : "☀️ Day Shift"}
                          </Button>
                        </div>
                        <div className="flex items-center justify-between text-xs text-muted-foreground border-t pt-2">
                          <span>Estimated Gross:</span>
                          <strong className="text-emerald-700 dark:text-emerald-400 font-semibold text-sm">
                            {preview.text}
                          </strong>
                        </div>
                      </div>
                    );
                  })()}
                </div>
                <DialogFooter>
                  <Button variant="outline" onClick={() => setIsEditHistoryOpen(false)} disabled={submitting}>Cancel</Button>
                  <Button onClick={handleHistoryEditSubmit} disabled={submitting}>
                    {submitting && <Loader2 className="w-4 h-4 mr-2 animate-spin" />} Save Changes
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}
