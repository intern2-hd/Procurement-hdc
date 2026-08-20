"use client";

import React, { useEffect, useState, useRef } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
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
import { DailyWagerService, DailyWorker, WorkerAttendanceRecord } from "@/middleware/services/security/dailyWagerService";
import { Loader2, Plus, Clock, UserCheck, ChevronLeft, ChevronRight, Edit, Trash, Calendar } from "lucide-react";
import { format, differenceInMinutes } from "date-fns";
import useSearchStore from "@/stores/searchStore";

export default function DailyWagerPage() {
  const [dailyWorkers, setDailyWorkers] = useState<DailyWorker[]>([]);
  const [todayEntries, setTodayEntries] = useState<WorkerAttendanceRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const dataFetched = useRef(false);
  const [submitting, setSubmitting] = useState(false);
  
  // History state
  const [historyEntries, setHistoryEntries] = useState<WorkerAttendanceRecord[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyPage, setHistoryPage] = useState(1);
  const [historyLimit, setHistoryLimit] = useState("25");
  const [historyTotalPages, setHistoryTotalPages] = useState(1);
  const [activeTab, setActiveTab] = useState("gate-entry");
  const historyFetched = useRef(false);

  // Use Global Search Store
  const searchTerm = useSearchStore((state) => state.searchTerm);

  // Dialog states
  const [isAddWorkerOpen, setIsAddWorkerOpen] = useState(false);
  const [newWorkerName, setNewWorkerName] = useState("");
  const [newWorkerPhone, setNewWorkerPhone] = useState("");

  const [editWorkerObj, setEditWorkerObj] = useState<DailyWorker | null>(null);
  const [isEditWorkerOpen, setIsEditWorkerOpen] = useState(false);
  const [editWorkerName, setEditWorkerName] = useState("");
  const [editWorkerPhone, setEditWorkerPhone] = useState("");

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

  const fetchData = async (showLoader = false) => {
    try {
      if (showLoader) setLoading(true);
      const [workersRes, entriesRes] = await Promise.all([
        DailyWagerService.getDailyWorkers(),
        DailyWagerService.getTodayEntries(),
      ]);
      setDailyWorkers(workersRes.workers);
      setTodayEntries(entriesRes.entries);
      dataFetched.current = true;
    } catch (error) {
      toast.error("Failed to fetch daily wager data.");
    } finally {
      if (showLoader) setLoading(false);
    }
  };

  const fetchHistory = async (page: number, limit: string, search: string, showLoader = true) => {
    try {
      if (showLoader && !historyFetched.current) setHistoryLoading(true);
      const res = await DailyWagerService.getHistory(page, limit, search);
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
        fetchHistory(1, historyLimit, searchTerm, !historyFetched.current);
      }, 300);
      return () => clearTimeout(timeout);
    }
  }, [activeTab, historyLimit, searchTerm]);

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
        mobile_number: newWorkerPhone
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
    const tempWorker: DailyWorker = { id: -Date.now(), name: newWorkerName, mobile_number: newWorkerPhone, is_daily: true };
    // Optimistic: add card immediately
    setDailyWorkers(prev => [...prev, tempWorker]);
    setIsAddWorkerOpen(false);
    resetForm();
    setSubmitting(true);
    try {
      const res = await DailyWagerService.addWorker({
        name: newWorkerName,
        mobile_number: newWorkerPhone,
        add_to_daily: true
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
        mobile_number: editWorkerPhone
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
    
    // Date
    let dateVal = "";
    if (entry.date) {
      dateVal = entry.date;
    } else if (entry.clock_in) {
      dateVal = entry.clock_in.substring(0, 10);
    }
    setEditHistoryDate(dateVal);
    
    // Extract time-only (HH:MM) from datetime strings
    setEditHistoryClockIn(entry.clock_in ? entry.clock_in.substring(11, 16) : "");
    setEditHistoryClockOut(entry.clock_out ? entry.clock_out.substring(11, 16) : "");
    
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
      await DailyWagerService.editHistory(editingHistoryId, {
        date: editHistoryDate || undefined,
        clock_in_time: editHistoryClockIn || undefined,
        clock_out_time: editHistoryClockOut || undefined,
        worker_name: editHistoryWorkerName || undefined,
        mobile_number: editHistoryWorkerPhone || undefined,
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
  };

  const openEditWorker = (id: number, name: string, phone: string) => {
    setEditWorkerObj({ id, name, mobile_number: phone, is_daily: false });
    setEditWorkerName(name);
    setEditWorkerPhone(phone);
    setIsEditWorkerOpen(true);
  };

  const formatTime = (dateStr: string | null) => {
    if (!dateStr) return "--";
    return format(new Date(dateStr), "hh:mm a");
  };

  const formatDate = (dateStr: string | null) => {
    if (!dateStr) return "--";
    return format(new Date(dateStr), "MMM dd, yyyy");
  };

  const getGrossHours = (clockIn: string | null, clockOut: string | null) => {
    if (!clockIn || !clockOut) return "--";
    const mins = differenceInMinutes(new Date(clockOut), new Date(clockIn));
    if (mins < 0) return "--";
    const hrs = Math.floor(mins / 60);
    const rmins = mins % 60;
    return `${hrs}h ${rmins}m`;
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

  return (
    <div className="min-h-screen bg-background p-6">
      <div className="max-w-7xl mx-auto space-y-6">
        
        {/* Header Section */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-bold text-foreground">Security</h1>
            <p className="text-sm text-muted-foreground">Daily Portal</p>
          </div>
          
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
        </div>

        <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
          <TabsList className="mb-4">
            <TabsTrigger value="gate-entry" disabled={submitting}>Gate Entry</TabsTrigger>
            <TabsTrigger value="history" disabled={submitting}>History</TabsTrigger>
          </TabsList>

          <TabsContent value="gate-entry" className="space-y-8">
            
            {/* Daily Workers Section */}
            <div>
              <div className="flex items-center gap-2 mb-4">
                <div className="p-1.5 bg-indigo-100 rounded-md">
                  <UserCheck className="w-4 h-4 text-indigo-600" />
                </div>
                <div>
                  <h2 className="text-lg font-semibold">Daily Workers</h2>
                  <p className="text-xs text-muted-foreground">Contract workers - Click to clock in</p>
                </div>
              </div>
              
              {loading && dailyWorkers.length === 0 ? (
                <div className="flex justify-center p-8"><Loader2 className="w-6 h-6 animate-spin" /></div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
                  {dailyWorkers.map((worker) => {
                    const isClockedIn = isWorkerClockedIn(worker.id);
                    return (
                      <Card key={worker.id} className="border-emerald-100 hover:border-emerald-200 transition-colors relative group">
                        <div className="absolute top-2 right-2 flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity bg-white/80 rounded-md backdrop-blur-sm z-10">
                          <Button variant="ghost" size="icon" className="h-6 w-6 text-indigo-500 hover:text-indigo-600 hover:bg-indigo-50" onClick={() => openEditWorker(worker.id, worker.name, worker.mobile_number)} title="Edit Worker" disabled={submitting}>
                            <Edit className="h-3 w-3" />
                          </Button>
                          <Button variant="ghost" size="icon" className="h-6 w-6 text-red-500 hover:text-red-600 hover:bg-red-50" onClick={() => handleDeleteWorker(worker.id)} title="Remove from Daily" disabled={submitting}>
                            <Trash className="h-3 w-3" />
                          </Button>
                        </div>

                        <CardContent className="p-4 flex flex-col gap-3">
                          <div className="flex justify-between items-start">
                            <div className="flex items-center gap-2">
                              <div className="w-8 h-8 rounded-full bg-emerald-100 flex items-center justify-center text-emerald-700 font-bold text-xs uppercase">
                                {worker.name.substring(0, 2)}
                              </div>
                              <div>
                                <div className="font-semibold text-sm truncate w-24" title={worker.name}>{worker.name}</div>
                                <div className="text-xs text-muted-foreground">{worker.mobile_number}</div>
                              </div>
                            </div>
                          </div>
                          {isClockedIn ? (
                            <Button 
                              variant="outline" 
                              size="sm" 
                              disabled
                              className="w-full text-emerald-600 border-emerald-200 bg-emerald-50"
                            >
                              <UserCheck className="w-4 h-4 mr-2" /> Clocked In
                            </Button>
                          ) : (
                            <Button 
                              variant="outline" 
                              size="sm" 
                              className="w-full text-emerald-600 border-emerald-200 hover:bg-emerald-50"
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
                  {dailyWorkers.length === 0 && (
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
                  <h2 className="text-lg font-semibold">Today's Active Gate Entries</h2>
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
              <CardHeader className="flex flex-row items-center justify-between">
                <div>
                  <CardTitle>Clock Out History</CardTitle>
                  <CardDescription>
                    List of all completed worker entries. (Search using top navbar)
                  </CardDescription>
                </div>
                <div className="flex items-center gap-3">
                  <Select value={historyLimit} onValueChange={setHistoryLimit} disabled={submitting}>
                    <SelectTrigger className="w-[100px]">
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
                                {entry.is_daily && (
                                  <Badge variant="secondary" className="text-[10px] bg-indigo-50 text-indigo-600 border-indigo-100 px-1 py-0 h-4">DAILY</Badge>
                                )}
                              </div>
                            </TableCell>
                            <TableCell className="text-sm text-muted-foreground">{entry.mobile_number}</TableCell>
                            <TableCell className="font-medium">{formatDate(entry.date || entry.clock_in)}</TableCell>
                            <TableCell className="text-muted-foreground text-sm">{formatTime(entry.clock_in)}</TableCell>
                            <TableCell className="text-muted-foreground text-sm">{formatTime(entry.clock_out)}</TableCell>
                            <TableCell className="font-medium">{getGrossHours(entry.clock_in, entry.clock_out)}</TableCell>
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
