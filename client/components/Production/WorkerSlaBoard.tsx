"use client";

import useStore from "@/stores/authStore";

import React, { useState, useEffect, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { 
  Clock, Users, CheckCircle2, AlertCircle, Calendar, 
  TrendingUp, BarChart3, Timer, ChevronRight, Activity, 
  Package, Sparkles, Check, AlertTriangle, ShieldCheck,
  Loader2
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ProductionTaskServices } from "@/middleware/services/worker-tasks/productionTaskServices";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

interface WorkerSlaBoardProps {
  tasks: any[];
}

export default function WorkerSlaBoard({ tasks }: WorkerSlaBoardProps) {
  const selectedLocation = useStore((state) => state.selectedLocation);

  // Get unique workers list from tasks prop
  const workersList = useMemo(() => {
    const unique = new Map();
    tasks.forEach((t) => {
      if (t.worker_id && t.worker_name) {
        unique.set(t.worker_id, t.worker_name);
      }
    });
    return Array.from(unique.entries()).map(([id, name]) => ({ id, name }));
  }, [tasks]);

  const [selectedWorkerId, setSelectedWorkerId] = useState<number | null>(null);
  const [subTab, setSubTab] = useState<"summary" | "detail">("summary");
  
  // Set default dates: fromDate = 7 days ago, toDate = today
  const [fromDate, setFromDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 7);
    return d.toISOString().split("T")[0];
  });
  const [toDate, setToDate] = useState(() => {
    return new Date().toISOString().split("T")[0];
  });

  // Auto-select first worker once list is loaded
  useEffect(() => {
    if (workersList.length > 0 && selectedWorkerId === null) {
      setSelectedWorkerId(workersList[0].id);
    }
  }, [workersList, selectedWorkerId]);

  // Query Dashboard data
  const { data, isLoading, isError, refetch, isFetching } = useQuery({
    queryKey: ["workerSlaDashboard", selectedWorkerId, fromDate, toDate],
    queryFn: () => {
      if (!selectedWorkerId) return null;
      return ProductionTaskServices.getWorkerDashboard(selectedWorkerId, fromDate, toDate);
    },
    enabled: !!selectedWorkerId,
  });

  // Query Performance Summary data
  const { data: summaryListRes, isLoading: isSummaryLoading, isError: isSummaryError, refetch: refetchSummary, isFetching: isSummaryFetching } = useQuery({
    queryKey: ["workerPerformanceSummary", fromDate, toDate, selectedLocation],
    queryFn: () => ProductionTaskServices.getWorkerPerformanceSummary(fromDate, toDate, selectedLocation || undefined),
  });

  const summaryList = summaryListRes?.workers || [];

  const summary = data?.summary || null;
  const timesheet = data?.daily_timesheet || [];
  const history = data?.task_history || [];
  const dailyHoursChart = data?.charts?.daily_hours || [];

  const formatHours = (hours: number) => {
    const h = Math.floor(hours);
    const m = Math.round((hours - h) * 60);
    return h > 0 ? `${h}h ${m}m` : `${m}m`;
  };

  const formatTimeIso = (isoStr: string | null) => {
    if (!isoStr) return "N/A";
    try {
      const date = new Date(isoStr);
      return date.toLocaleTimeString("en-IN", {
        timeZone: "Asia/Kolkata",
        hour: "2-digit",
        minute: "2-digit",
        hour12: true
      });
    } catch (e) {
      console.error("Error formatting time string:", e);
      return "N/A";
    }
  };

  const slaAdherence = useMemo(() => {
    if (!summary) return 0;
    const totalDays = (summary.sla_met_days || 0) + (summary.sla_missed_days || 0);
    if (totalDays === 0) return 0;
    return Math.round((summary.sla_met_days / totalDays) * 100);
  }, [summary]);

  const handleAudit = () => {
    if (subTab === "detail") {
      if (!selectedWorkerId) {
        toast.error("Please select a worker first");
        return;
      }
      refetch();
    } else {
      refetchSummary();
    }
  };

  return (
    <div className="space-y-8 animate-in fade-in duration-500">
      
      {/* 🛠️ CONTROL BAR */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-[2.5rem] p-6 shadow-xl flex flex-col lg:flex-row justify-between items-center gap-6">
        <div className="flex items-center gap-4">
          <div className="bg-blue-600/10 p-3.5 rounded-3xl border border-blue-500/20 text-blue-600">
            <Timer size={24} />
          </div>
          <div>
            <h3 className="text-lg font-black text-slate-900 dark:text-white tracking-tight leading-none uppercase italic">SLA & Attendance Hub</h3>
            <p className="text-[10px] font-bold text-slate-400 uppercase mt-1">Audit daily check-ins, tasks, and worker productivity</p>
          </div>
        </div>

        <div className="flex flex-wrap lg:flex-nowrap items-center gap-4 w-full lg:w-auto">
          {/* Worker Selector - Only show in Detail mode */}
          {subTab === "detail" && (
            <div className="flex-1 lg:flex-none animate-in fade-in duration-300">
              <select
                value={selectedWorkerId || ""}
                onChange={(e) => setSelectedWorkerId(Number(e.target.value))}
                className="w-full lg:w-60 h-12 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 px-5 text-xs font-black uppercase tracking-wider outline-none cursor-pointer focus:border-blue-500 transition-colors"
              >
                <option value="" disabled>-- Select Karigar --</option>
                {workersList.map((w) => (
                  <option key={w.id} value={w.id}>{w.name}</option>
                ))}
              </select>
            </div>
          )}

          {/* Date Picker - From */}
          <div className="flex items-center gap-2 bg-slate-50 dark:bg-slate-950 px-4 py-2 rounded-2xl border border-slate-200 dark:border-slate-800">
            <span className="text-[9px] font-black uppercase text-slate-400">From</span>
            <input 
              type="date" 
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="text-xs font-bold outline-none bg-transparent text-slate-700 dark:text-white cursor-pointer"
            />
          </div>

          {/* Date Picker - To */}
          <div className="flex items-center gap-2 bg-slate-50 dark:bg-slate-950 px-4 py-2 rounded-2xl border border-slate-200 dark:border-slate-800">
            <span className="text-[9px] font-black uppercase text-slate-400">To</span>
            <input 
              type="date" 
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="text-xs font-bold outline-none bg-transparent text-slate-700 dark:text-white cursor-pointer"
            />
          </div>

          <Button 
            onClick={handleAudit} 
            disabled={subTab === "detail" ? (isLoading || isFetching) : (isSummaryLoading || isSummaryFetching)}
            className="h-12 px-8 rounded-2xl bg-slate-900 dark:bg-blue-600 text-white font-black uppercase text-[10px] tracking-widest shadow-lg flex gap-2 active:scale-95 transition-transform"
          >
            {(subTab === "detail" ? (isLoading || isFetching) : (isSummaryLoading || isSummaryFetching)) ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Sparkles size={14} />
            )}
            Run Audit
          </Button>
        </div>
      </div>

      {/* 🚀 SUB-TAB SWITCHER */}
      <div className="flex bg-slate-100 dark:bg-slate-950 p-1.5 rounded-[2rem] w-fit border border-slate-200 dark:border-slate-800 shadow-inner">
        <button 
          onClick={() => setSubTab("summary")}
          className={`px-8 py-3 rounded-[1.5rem] font-black text-xs uppercase tracking-widest transition-all ${
            subTab === "summary" ? "bg-white dark:bg-slate-900 text-blue-600 shadow-md" : "text-slate-500 hover:text-slate-700"
          }`}
        >
          Performance Summary
        </button>
        <button 
          onClick={() => setSubTab("detail")}
          className={`px-8 py-3 rounded-[1.5rem] font-black text-xs uppercase tracking-widest transition-all ${
            subTab === "detail" ? "bg-white dark:bg-slate-900 text-blue-600 shadow-md" : "text-slate-500 hover:text-slate-700"
          }`}
        >
          Worker Detail Dashboard
        </button>
      </div>

      {/* 🚀 CONDITIONAL SUB-TAB VIEWS */}
      {subTab === "summary" ? (
        /* --- 🥇 PERFORMANCE SUMMARY TABLE VIEW --- */
        <div className="bg-white dark:bg-slate-900 rounded-[3rem] shadow-2xl shadow-slate-200/50 dark:shadow-none border border-slate-100 dark:border-slate-800 overflow-hidden animate-in fade-in duration-500">
          <div className="p-8 border-b border-slate-50 dark:border-slate-800 flex justify-between items-center">
            <h2 className="text-xl font-black text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
              <Users className="text-blue-600" size={22} />
              Worker Performance Summary
            </h2>
            <Badge className="bg-blue-50 dark:bg-blue-950/30 text-blue-600 dark:text-blue-400 border-none font-black text-[9px] uppercase tracking-wider">
              {summaryList.length} Active Workers Audited
            </Badge>
          </div>

          {isSummaryLoading ? (
            <div className="h-96 flex flex-col items-center justify-center gap-4">
              <Loader2 size={40} className="text-blue-600 animate-spin" />
              <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Loading performance summary...</p>
            </div>
          ) : isSummaryError ? (
            <div className="h-96 flex flex-col items-center justify-center text-red-500 bg-red-50/10 rounded-[3rem] border border-dashed border-red-200 m-8">
              <AlertCircle size={40} className="mb-2 opacity-50" />
              <p className="font-black uppercase text-xs tracking-widest">Failed to Retrieve Summary</p>
              <p className="text-slate-400 text-[10px] font-bold mt-1">Check network connection and retry.</p>
            </div>
          ) : summaryList.length === 0 ? (
            <div className="h-96 flex flex-col items-center justify-center text-slate-400">
              <Users size={40} className="mb-2 opacity-50" />
              <p className="font-black uppercase text-xs tracking-widest">No Records Found</p>
              <p className="text-[10px] font-bold mt-1">Try expanding the date range filters.</p>
            </div>
          ) : (
            <div className="p-6 overflow-x-auto">
              <Table className="border-separate border-spacing-y-2">
                <TableHeader className="bg-slate-50/50 dark:bg-slate-950/20">
                  <TableRow className="border-none hover:bg-transparent">
                    <TableHead className="font-black text-[10px] uppercase tracking-widest text-slate-400 pl-8">Rank</TableHead>
                    <TableHead className="font-black text-[10px] uppercase tracking-widest text-slate-400 pl-4">Worker</TableHead>
                    <TableHead className="text-center font-black text-[10px] uppercase tracking-widest text-slate-400">Total Hours</TableHead>
                    <TableHead className="text-center font-black text-[10px] uppercase tracking-widest text-slate-400">Avg Hours/Day</TableHead>
                    <TableHead className="text-center font-black text-[10px] uppercase tracking-widest text-slate-400">Working Days</TableHead>
                    <TableHead className="text-center font-black text-[10px] uppercase tracking-widest text-slate-400">Tasks Completed</TableHead>
                    <TableHead className="text-center font-black text-[10px] uppercase tracking-widest text-slate-400">Units Produced</TableHead>
                    <TableHead className="text-right font-black text-[10px] uppercase tracking-widest text-slate-400 pr-8">SLA Adherence</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {summaryList.map((w: any, index: number) => {
                    const rank = index + 1;
                    let rankEmoji = "";
                    if (rank === 1) rankEmoji = "🥇";
                    else if (rank === 2) rankEmoji = "🥈";
                    else if (rank === 3) rankEmoji = "🥉";
                    else rankEmoji = `#${rank}`;

                    return (
                      <TableRow 
                        key={w.worker_id} 
                        className="bg-slate-50/50 dark:bg-slate-950/20 border-none rounded-2xl hover:bg-blue-50/40 dark:hover:bg-blue-950/20 transition-all cursor-pointer group"
                        onClick={() => {
                          setSelectedWorkerId(w.worker_id);
                          setSubTab("detail");
                        }}
                      >
                        <TableCell className="pl-8 py-5 font-black text-slate-700 dark:text-slate-300 text-sm rounded-l-2xl">
                          <span className="text-lg">{rankEmoji}</span>
                        </TableCell>
                        <TableCell className="pl-4 font-black text-slate-900 dark:text-white text-sm group-hover:text-blue-600 transition-colors">
                          {w.worker_name}
                        </TableCell>
                        <TableCell className="text-center font-bold text-slate-700 dark:text-slate-300 tabular-nums">
                          {w.total_hours}h
                        </TableCell>
                        <TableCell className="text-center font-bold text-slate-700 dark:text-slate-300 tabular-nums">
                          {w.avg_hours_per_day}h
                        </TableCell>
                        <TableCell className="text-center font-bold text-slate-700 dark:text-slate-300 tabular-nums">
                          {w.working_days} days
                        </TableCell>
                        <TableCell className="text-center font-bold text-slate-700 dark:text-slate-300 tabular-nums">
                          {w.tasks_completed}
                        </TableCell>
                        <TableCell className="text-center font-black text-indigo-600 dark:text-indigo-400 tabular-nums">
                          {w.units_produced}
                        </TableCell>
                        <TableCell className="text-right pr-8 rounded-r-2xl">
                          <div className="flex items-center justify-end gap-3">
                            <span className="text-[10px] font-bold text-slate-400 uppercase">
                              {w.sla_met_days} / {w.working_days} Met
                            </span>
                            <Badge className={cn(
                              "border-none font-black text-[9px] uppercase tracking-widest",
                              w.sla_percentage >= 80 
                                ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400" 
                                : w.sla_percentage >= 50 
                                  ? "bg-amber-100 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400" 
                                  : "bg-red-100 text-red-700 dark:bg-red-950/40 dark:text-red-400"
                            )}>
                              {w.sla_percentage}%
                            </Badge>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </div>
      ) : (
        /* --- 📊 WORKER DETAIL DASHBOARD VIEW --- */
        <>
          {isLoading ? (
            <div className="h-96 flex flex-col items-center justify-center gap-4 bg-white dark:bg-slate-900 border border-dashed rounded-[3rem] border-slate-200 dark:border-slate-800 animate-in fade-in duration-500">
              <Loader2 size={40} className="text-blue-600 animate-spin" />
              <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Analyzing Worker timesheet & productivity...</p>
            </div>
          ) : isError ? (
            <div className="h-96 flex flex-col items-center justify-center text-red-500 bg-red-50/10 rounded-[3rem] border border-dashed border-red-200 m-8">
              <AlertCircle size={40} className="mb-2 opacity-50" />
              <p className="font-black uppercase text-xs tracking-widest">Audit Retrieval Failed</p>
              <p className="text-slate-400 text-[10px] font-bold mt-1">Make sure dates are in the correct range and database is online.</p>
            </div>
          ) : !summary ? (
            <div className="h-96 flex flex-col items-center justify-center bg-white dark:bg-slate-900 border border-dashed rounded-[3rem] text-slate-400 border-slate-200 dark:border-slate-800">
              <Users size={40} className="mb-2 opacity-50" />
              <p className="font-black uppercase text-xs tracking-widest">No Worker Selected</p>
              <p className="text-[10px] font-bold text-slate-400 mt-1">Please pick a worker from the dropdown list to audit SLA reports.</p>
            </div>
          ) : (
            <div className="space-y-8 animate-in fade-in duration-700">

              {/* 📊 SUMMARY CARDS GRID */}
              <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
                
                {/* CARD 1: TOTAL HOURS */}
                <div className="bg-white dark:bg-slate-900 p-8 rounded-[2.5rem] shadow-xl border border-slate-100 dark:border-slate-800 flex flex-col justify-between hover:border-indigo-100 dark:hover:border-indigo-900 transition-all">
                  <div className="flex justify-between items-start mb-4">
                    <div className="p-3 bg-indigo-50 dark:bg-indigo-950/30 rounded-2xl text-indigo-600"><Clock size={20} /></div>
                    <Badge variant="outline" className="border-slate-200 dark:border-slate-800 text-[9px] uppercase font-black">Target: 8h/day</Badge>
                  </div>
                  <div>
                    <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">Total Time Worked</h4>
                    <p className="text-3xl font-black text-slate-900 dark:text-white tracking-tighter">{formatHours(summary.total_hours)}</p>
                    <p className="text-[9px] font-bold text-slate-400 mt-2 uppercase">across selected date range</p>
                  </div>
                </div>

                {/* CARD 2: SLA ADHERENCE */}
                <div className="bg-white dark:bg-slate-900 p-8 rounded-[2.5rem] shadow-xl border border-slate-100 dark:border-slate-800 flex flex-col justify-between hover:border-emerald-100 dark:hover:border-emerald-900 transition-all">
                  <div className="flex justify-between items-start mb-4">
                    <div className="p-3 bg-emerald-50 dark:bg-emerald-950/30 rounded-2xl text-emerald-600"><ShieldCheck size={20} /></div>
                    <Badge className={cn("text-[9px] uppercase font-black border-none", slaAdherence >= 80 ? "bg-emerald-500" : "bg-amber-500")}>
                      {slaAdherence}% Adherence
                    </Badge>
                  </div>
                  <div>
                    <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">SLA Compliance</h4>
                    <p className="text-3xl font-black text-slate-900 dark:text-white tracking-tighter">{summary.sla_met_days} Met / {summary.sla_missed_days} Missed</p>
                    <div className="w-full bg-slate-100 dark:bg-slate-800 rounded-full h-1.5 mt-3">
                      <div className="h-full bg-emerald-500 rounded-full transition-all duration-1000" style={{ width: `${slaAdherence}%` }} />
                    </div>
                  </div>
                </div>

                {/* CARD 3: UNITS COMPLETED */}
                <div className="bg-white dark:bg-slate-900 p-8 rounded-[2.5rem] shadow-xl border border-slate-100 dark:border-slate-800 flex flex-col justify-between hover:border-amber-100 dark:hover:border-amber-900 transition-all">
                  <div className="flex justify-between items-start mb-4">
                    <div className="p-3 bg-amber-50 dark:bg-amber-950/30 rounded-2xl text-amber-600"><TrendingUp size={20} /></div>
                    <Badge variant="outline" className="border-slate-200 dark:border-slate-800 text-[9px] uppercase font-black">Speed</Badge>
                  </div>
                  <div>
                    <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">Productivity Output</h4>
                    <p className="text-3xl font-black text-slate-900 dark:text-white tracking-tighter">{summary.units_per_hour} <span className="text-base font-black text-slate-400">units/hr</span></p>
                    <p className="text-[9px] font-bold text-slate-400 mt-2 uppercase">{summary.completed_qty} / {summary.assigned_qty} units completed</p>
                  </div>
                </div>

                {/* CARD 4: TASKS */}
                <div className="bg-white dark:bg-slate-900 p-8 rounded-[2.5rem] shadow-xl border border-slate-100 dark:border-slate-800 flex flex-col justify-between hover:border-purple-100 dark:hover:border-purple-900 transition-all">
                  <div className="flex justify-between items-start mb-4">
                    <div className="p-3 bg-purple-50 dark:bg-purple-950/30 rounded-2xl text-purple-600"><Package size={20} /></div>
                    <Badge variant="outline" className="border-slate-200 dark:border-slate-800 text-[9px] uppercase font-black">History</Badge>
                  </div>
                  <div>
                    <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">Batch Tasks Managed</h4>
                    <p className="text-3xl font-black text-slate-900 dark:text-white tracking-tighter">{summary.tasks_completed} Completed</p>
                    <p className="text-[9px] font-bold text-slate-400 mt-2 uppercase">total tasks assigned: {history.length}</p>
                  </div>
                </div>

              </div>

              {/* 📈 DAILY HOURS LOGGED BAR CHART (Custom CSS implementation) */}
              <div className="bg-white dark:bg-slate-900 p-8 rounded-[3rem] border border-slate-100 dark:border-slate-800 shadow-2xl">
                 <div className="flex justify-between items-center mb-10">
                    <div>
                       <h3 className="text-lg font-black text-slate-900 dark:text-white tracking-tight uppercase italic flex items-center gap-2">
                         <BarChart3 size={18} className="text-indigo-600"/> Hours Audited Daily
                       </h3>
                       <p className="text-[10px] text-slate-400 font-bold uppercase mt-1">Audit compliance against standard 8 hour SLA bar</p>
                    </div>
                 </div>

                 {dailyHoursChart.length === 0 ? (
                    <div className="py-16 text-center text-slate-400 font-bold uppercase text-[10px] italic border-2 border-dashed rounded-3xl border-slate-100 dark:border-slate-800">
                       No daily timesheet data logged for this range.
                    </div>
                 ) : (
                    <div className="grid grid-cols-[auto_1fr] gap-6">
                       {/* Y-Axis Labels */}
                       <div className="flex flex-col justify-between h-[120px] text-[10px] font-black text-slate-400 select-none pr-3 border-r border-slate-100 dark:border-slate-800/50 pb-1 mb-8 self-end">
                         <span className="leading-none">12h</span>
                         <span className="leading-none">8h</span>
                         <span className="leading-none">4h</span>
                         <span className="leading-none">0h</span>
                       </div>

                       {/* Chart Grid & Scrollable Bars */}
                       <div className="relative overflow-x-auto custom-scrollbar">
                         <div className="relative h-[190px] min-w-full">
                           {/* Grid Reference Lines */}
                           <div className="absolute left-0 right-0 bottom-8 h-[120px] flex flex-col justify-between pointer-events-none z-0">
                             <div className="border-b border-dashed border-slate-100 dark:border-slate-800/40 w-full h-0" /> {/* 12h line */}
                             <div className="border-b border-dashed border-emerald-500/30 w-full h-0 relative"> {/* 8h SLA target line */}
                               <span className="absolute right-2 -top-2.5 text-[8px] font-black uppercase text-emerald-500 bg-white dark:bg-slate-900 px-2 py-0.5 rounded border border-emerald-500/20 shadow-sm z-20">
                                 SLA Target (8h)
                               </span>
                             </div>
                             <div className="border-b border-dashed border-slate-100 dark:border-slate-800/40 w-full h-0" /> {/* 4h line */}
                             <div className="border-b border-dashed border-slate-200 dark:border-slate-800 w-full h-0" /> {/* 0h base line */}
                           </div>

                           {/* Scrollable Bars Wrapper */}
                           <div className="relative z-10 flex items-end gap-6 px-4 h-full min-w-full">
                             {dailyHoursChart.map((d: any, index: number) => {
                               const percent = Math.min((d.hours / 12) * 100, 100); // Scaled against 12 hrs max
                               const meetsSla = d.hours >= 8.0;
                               return (
                                 <div key={index} className="flex flex-col items-center w-14 flex-none group relative h-full">
                                   {/* Tooltip on hover */}
                                   <div className="absolute top-1 left-1/2 -translate-x-1/2 bg-slate-950 text-white text-[10px] font-black uppercase px-2.5 py-1.5 rounded-xl shadow-xl opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none whitespace-nowrap z-50">
                                      {d.hours.toFixed(2)} Hours ({meetsSla ? "SLA Met" : "Shortage"})
                                   </div>
                                   
                                   {/* Value Label above Bar */}
                                   <span className={cn(
                                     "absolute bottom-[154px] text-[9px] font-black transition-colors leading-none text-center w-full",
                                     meetsSla ? "text-emerald-500" : "text-amber-500"
                                   )}>
                                     {d.hours.toFixed(1)}h
                                   </span>

                                   {/* The Bar Container */}
                                   <div className="absolute bottom-8 left-0 right-0 bg-slate-50 dark:bg-slate-950/40 rounded-t-xl flex items-end h-[120px]">
                                      <div 
                                        className={cn(
                                          "w-full rounded-t-xl transition-all duration-1000 origin-bottom hover:scale-x-105",
                                          meetsSla 
                                            ? "bg-gradient-to-t from-emerald-500 to-emerald-400 shadow-md shadow-emerald-500/10" 
                                            : "bg-gradient-to-t from-amber-500 to-amber-400 shadow-md shadow-amber-500/10"
                                        )} 
                                        style={{ height: `${percent || 5}%` }} 
                                      />
                                   </div>

                                   {/* Date */}
                                   <span className="absolute bottom-0 h-8 flex items-center justify-center text-[9px] font-bold text-slate-400 uppercase whitespace-nowrap leading-none">
                                     {d.date.split("-").slice(1).reverse().join("/")}
                                   </span>
                                 </div>
                               );
                             })}
                           </div>
                         </div>
                       </div>
                    </div>
                 )}
              </div>

              {/* 📋 SECTION: TIMESHEETS & TASKS */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                 
                 {/* LEFT: DAILY ATTENDANCE & SLA LOG */}
                 <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-[3rem] p-8 shadow-2xl flex flex-col h-[50vh] overflow-hidden">
                   <div className="mb-6 flex justify-between items-center">
                      <h4 className="text-[11px] font-black text-indigo-600 uppercase tracking-widest flex items-center gap-2">
                        <Activity size={14}/> Daily SLA Compliance Log
                      </h4>
                      <Badge className="bg-indigo-50 text-indigo-600 border-none font-black text-[9px] uppercase tracking-wider">{timesheet.length} Days Recorded</Badge>
                   </div>
                   
                   <div className="flex-1 overflow-auto custom-scrollbar">
                      <Table className="border-separate border-spacing-y-2">
                        <TableHeader className="sticky top-0 bg-white dark:bg-slate-900 z-10">
                          <TableRow className="border-none hover:bg-transparent">
                            <TableHead className="text-[10px] font-black uppercase text-slate-400 tracking-widest pl-4">Date</TableHead>
                            <TableHead className="text-center text-[10px] font-black uppercase text-slate-400 tracking-widest">SLA Status</TableHead>
                            <TableHead className="text-center text-[10px] font-black uppercase text-slate-400 tracking-widest">Clock In</TableHead>
                            <TableHead className="text-center text-[10px] font-black uppercase text-slate-400 tracking-widest">Clock Out</TableHead>
                            <TableHead className="text-right text-[10px] font-black uppercase text-slate-400 tracking-widest pr-4">Hours</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {timesheet.length === 0 ? (
                            <TableRow>
                              <TableCell colSpan={5} className="h-48 text-center text-slate-400 italic uppercase text-[10px] font-bold">
                                No attendance records logged.
                              </TableCell>
                            </TableRow>
                          ) : (
                            timesheet.map((day: any, idx: number) => (
                              <TableRow key={idx} className="bg-slate-50/50 dark:bg-slate-950/20 border-none rounded-2xl hover:bg-slate-50 transition-colors">
                                <TableCell className="font-bold text-xs pl-4 rounded-l-2xl py-3.5 text-slate-900 dark:text-slate-100">{day.date}</TableCell>
                                <TableCell className="text-center">
                                  <Badge className={cn(
                                    "border-none font-black text-[8px] uppercase tracking-widest",
                                    day.sla_status === "met" 
                                      ? "bg-emerald-100 text-emerald-700" 
                                      : day.sla_status === "absent"
                                        ? "bg-slate-100 text-slate-400 dark:bg-slate-800 dark:text-slate-500"
                                        : "bg-amber-100 text-amber-700"
                                  )}>
                                    {day.sla_status === "met" ? "SLA MET" : day.sla_status === "absent" ? "ABSENT" : "MISSED"}
                                  </Badge>
                                </TableCell>
                                <TableCell className="text-center font-mono text-[11px] font-medium text-slate-500">{formatTimeIso(day.first_start)}</TableCell>
                                <TableCell className="text-center font-mono text-[11px] font-medium text-slate-500">{formatTimeIso(day.last_end)}</TableCell>
                                <TableCell className="text-right font-black text-xs pr-4 rounded-r-2xl text-slate-900 dark:text-white">{day.worked_hours.toFixed(2)}h</TableCell>
                              </TableRow>
                            ))
                          )}
                        </TableBody>
                      </Table>
                   </div>
                 </div>

                 {/* RIGHT: TASK HISTORY */}
                 <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-[3rem] p-8 shadow-2xl flex flex-col h-[50vh] overflow-hidden">
                   <div className="mb-6 flex justify-between items-center">
                      <h4 className="text-[11px] font-black text-indigo-600 uppercase tracking-widest flex items-center gap-2">
                        <Package size={14}/> Handled Tasks History
                      </h4>
                      <Badge className="bg-indigo-50 text-indigo-600 border-none font-black text-[9px] uppercase tracking-wider">{history.length} Tasks audited</Badge>
                   </div>

                   <div className="flex-1 overflow-auto custom-scrollbar">
                      <Table className="border-separate border-spacing-y-2">
                        <TableHeader className="sticky top-0 bg-white dark:bg-slate-900 z-10">
                          <TableRow className="border-none hover:bg-transparent">
                            <TableHead className="text-[10px] font-black uppercase text-slate-400 tracking-widest pl-4">Task / SKU</TableHead>
                            <TableHead className="text-center text-[10px] font-black uppercase text-slate-400 tracking-widest">Assigned</TableHead>
                            <TableHead className="text-center text-[10px] font-black uppercase text-slate-400 tracking-widest">Completed</TableHead>
                            <TableHead className="text-center text-[10px] font-black uppercase text-slate-400 tracking-widest">Effort</TableHead>
                            <TableHead className="text-right text-[10px] font-black uppercase text-slate-400 tracking-widest pr-4">Status</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {history.length === 0 ? (
                            <TableRow>
                              <TableCell colSpan={5} className="h-48 text-center text-slate-400 italic uppercase text-[10px] font-bold">
                                No tasks found for this date range.
                              </TableCell>
                            </TableRow>
                          ) : (
                            history.map((task: any) => (
                              <TableRow key={task.task_id} className="bg-slate-50/50 dark:bg-slate-950/20 border-none rounded-2xl hover:bg-slate-50 transition-colors">
                                <TableCell className="pl-4 rounded-l-2xl py-3.5">
                                  <div className="flex flex-col">
                                    <span className="font-black text-xs text-slate-900 dark:text-white uppercase tracking-tight leading-none">{task.sku_code || "UNKNOWN"}</span>
                                    <span className="text-[9px] font-bold text-slate-400 mt-1 uppercase max-w-[150px] truncate">{task.product_name || "N/A"}</span>
                                  </div>
                                </TableCell>
                                <TableCell className="text-center font-bold text-slate-600 text-xs">{task.assigned_qty} units</TableCell>
                                <TableCell className="text-center font-black text-slate-900 dark:text-white text-xs">{task.completed_qty} units</TableCell>
                                <TableCell className="text-center font-mono text-[11px] font-bold text-indigo-500">
                                  {task.time_spent_seconds > 0 ? formatHours(task.time_spent_seconds / 3600) : "0m"}
                                </TableCell>
                                <TableCell className="text-right pr-4 rounded-r-2xl">
                                  <Badge className={cn(
                                    "border-none font-black text-[8px] uppercase tracking-widest",
                                    task.status === "completed" 
                                      ? "bg-emerald-100 text-emerald-700" 
                                      : task.status === "in_progress" 
                                        ? "bg-blue-100 text-blue-700" 
                                        : "bg-slate-100 text-slate-400"
                                  )}>
                                    {task.status}
                                  </Badge>
                                </TableCell>
                              </TableRow>
                            ))
                          )}
                        </TableBody>
                      </Table>
                   </div>
                 </div>

              </div>
            </div>
          )}
        </>
      )}

    </div>
  );
}
