"use client";

import useStore from "@/stores/authStore";

import React, { useEffect, useMemo, useState } from "react";
import { 
  Table, TableBody, TableCell, TableHead, 
  TableHeader, TableRow 
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { 
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter 
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { 
  Clock, Package, PlayCircle, Activity, Timer, 
  ChevronRight, CheckCircle2, Search, ImageIcon,
  MessageSquare, Trash2, Save, Edit3, Loader2,
  Users,
  Calendar
} from "lucide-react";
import { formatDateGlobal } from "@/components/ui/GlobalDateFormat";
import { ProductionTaskServices } from "@/middleware/services/worker-tasks/productionTaskServices";
import { toast } from "sonner";
import WorkerSlaBoard from "./WorkerSlaBoard";

interface AdminMonitoringProps {
  tasks: any[];
  onRefresh: () => void;
}

export default function AdminMonitoring({ tasks, onRefresh }: AdminMonitoringProps) {
  const [searchTerm, setSearchTerm] = useState("");
  const [isUpdating, setIsUpdating] = useState(false);
  const [activeView, setActiveView] = useState<"live" | "insights" | "worker_sla">("live") ;
  const [summaryData, setSummaryData] = useState<any>(null);
  const [isSummaryLoading, setIsSummaryLoading] = useState(false);
  const [selectedDept, setSelectedDept] = useState<string | null>(null);
  const selectedLocation = useStore((state) => state.selectedLocation);

  const [timeRange, setTimeRange] = useState<"today" | "week" | "month">("week");
  
  
  // Management Dialog State
  const [selectedTask, setSelectedTask] = useState<any>(null);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [editData, setEditData] = useState({ status: "", assigned_qty: 0, completed_qty: 0 });

  // 1. Fetch Insights Data
const fetchSummary = async () => {
  try {
    setIsSummaryLoading(true);
    // 🚀 Pass the timeRange to your service
    const data = await ProductionTaskServices.getProductionSummary(timeRange, selectedLocation || undefined);
    setSummaryData(data);
    console.log("Fetched production summary: ", data);
  } catch (err) {
    toast.error("Failed to load production summary");
  } finally {
    setIsSummaryLoading(false);
  }
};

// Trigger fetch when either view OR time range changes
useEffect(() => {
  if (activeView === "insights") {
    fetchSummary();
  }
}, [activeView, timeRange, selectedLocation]);


const chartData = useMemo(() => {
    return summaryData?.department_metrics?.map((d: any) => ({
      name: d.department,
      units: d.total_units,
    })) || [];
  }, [summaryData]);

  // 🔍 Filter tasks for Live Feed
  const filteredTasks = tasks.filter((task) => 
    task.worker_name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    task.sku_code?.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const openEditModal = (task: any) => {
    setSelectedTask(task);
    setEditData({ 
      status: task.status, 
      assigned_qty: task.assigned_qty, 
      completed_qty: task.completed_qty 
    });
    setIsEditModalOpen(true);
  };

  const handleAdminUpdate = async () => {
    try {
      setIsUpdating(true);
      await ProductionTaskServices.adminUpdateTask(selectedTask.id, editData);
      toast.success("Task updated successfully");
      setIsEditModalOpen(false);
      onRefresh();
    } catch (err) {
      toast.error("Failed to update task");
    } finally {
      setIsUpdating(false);
    }
  };

  const handleAdminDelete = async () => {
    if (!confirm("Are you sure? This will permanently delete the task and all session history.")) return;
    try {
      setIsUpdating(true);
      await ProductionTaskServices.adminDeleteTask(selectedTask.id);
      toast.success("Task deleted");
      setIsEditModalOpen(false);
      onRefresh();
    } catch (err) {
      toast.error("Failed to delete task");
    } finally {
      setIsUpdating(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* 🚀 1. TOP STATS - Always Visible */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
        <StatCard label="Live Workers" value={tasks.filter(t => t.is_currently_active).length} icon={<Activity className="text-emerald-500 animate-pulse" />} subText="Active right now" />
        <StatCard label="Total Tasks" value={tasks.length} icon={<Package className="text-blue-500" />} subText="Across all workers" />
        <StatCard label="Completed" value={tasks.filter(t => t.status === 'completed').length} icon={<CheckCircle2 className="text-emerald-500" />} subText="Finished batches" />
        <StatCard label="Total Units" value={tasks.reduce((acc, t) => acc + t.assigned_qty, 0)} icon={<Timer className="text-purple-500" />} subText="Target volume" />
      </div>

      {/* 🚀 2. TAB SWITCHER */}
      <div className="flex bg-slate-100 p-1.5 rounded-[2rem] w-fit border border-slate-200 shadow-inner">
        <button 
          onClick={() => setActiveView("live")}
          className={`px-8 py-3 rounded-[1.5rem] font-black text-xs uppercase tracking-widest transition-all ${
            activeView === "live" ? "bg-white text-blue-600 shadow-md" : "text-slate-500 hover:text-slate-700"
          }`}
        >
          Live Monitoring
        </button>
        <button 
          onClick={() => setActiveView("insights")}
          className={`px-8 py-3 rounded-[1.5rem] font-black text-xs uppercase tracking-widest transition-all ${
            activeView === "insights" ? "bg-white text-blue-600 shadow-md" : "text-slate-500 hover:text-slate-700"
          }`}
        >
          Production Insights
        </button>

        <button
  onClick={() => setActiveView("worker_sla")}
  className={`px-8 py-3 rounded-[1.5rem] font-black text-xs uppercase tracking-widest transition-all ${
    activeView === "worker_sla"
      ? "bg-white text-blue-600 shadow-md"
      : "text-slate-500 hover:text-slate-700"
  }`}
>
  Worker SLA
</button>
      </div>

      {/* 🚀 3. CONDITIONAL VIEWS */}
      {activeView === "live" ? (
        /* --- LIVE MONITORING VIEW --- */
        <div className="bg-white rounded-[3rem] shadow-2xl shadow-slate-200/50 border border-slate-100 overflow-hidden animate-in fade-in duration-500">
          <div className="p-8 border-b border-slate-50 flex flex-col md:flex-row justify-between items-center gap-4">
            <h2 className="text-xl font-black text-slate-900 tracking-tight flex items-center gap-2">
              <div className="h-2 w-2 rounded-full bg-blue-600" />
              Live Production Feed
            </h2>
            <div className="relative w-full md:w-96">
              <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
              <Input 
                placeholder="Search Worker or SKU..." 
                className="pl-12 rounded-2xl bg-slate-50 border-none h-12 focus:ring-2 focus:ring-blue-500 font-medium"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>
          </div>
          <Table>
            <TableHeader className="bg-slate-50/50">
              <TableRow className="hover:bg-transparent border-none">
                <TableHead className="font-black text-[10px] uppercase tracking-widest text-slate-400 h-14 pl-8">Worker</TableHead>
                <TableHead className="font-black text-[10px] uppercase tracking-widest text-slate-400">SKU Details</TableHead>
                <TableHead className="font-black text-[10px] uppercase tracking-widest text-slate-400">priority</TableHead>
                <TableHead className="font-black text-[10px] uppercase tracking-widest text-slate-400">Work-Type</TableHead>
                <TableHead className="font-black text-[10px] uppercase tracking-widest text-slate-400 text-center">Batch Progress</TableHead>
                <TableHead className="font-black text-[10px] uppercase tracking-widest text-slate-400">Worker Remarks</TableHead>
                <TableHead className="font-black text-[10px] uppercase tracking-widest text-slate-400 pr-8 text-right">Effort & Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredTasks.map((task) => (
                <TableRow 
                  key={task.id} 
                  className="group transition-colors hover:bg-blue-50/30 border-slate-50 cursor-pointer"
                  onClick={() => openEditModal(task)}
                >
                  <TableCell className="pl-8 py-6">
                    <div className="flex items-center gap-4">
                      <div className="h-10 w-10 rounded-xl bg-slate-900 text-white flex items-center justify-center font-black text-sm group-hover:bg-blue-600 transition-colors">
                        {task.worker_name?.[0]}
                      </div>
                      <div>
                        <p className="font-black text-slate-900 leading-none">{task.worker_name}</p>
                        <p className="text-[10px] text-slate-400 font-bold mt-1.5 uppercase">{formatDateGlobal(task.created_at)}</p>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center gap-4">
                      <div className="h-12 w-12 rounded-xl bg-slate-100 overflow-hidden border border-slate-200">
                        {task.image_url ? <img src={task.image_url} alt="" className="h-full w-full object-cover" /> : <div className="flex items-center justify-center h-full text-slate-300"><ImageIcon size={18} /></div>}
                      </div>
                      <div className="space-y-0.5">
                        <p className="font-black text-slate-900 leading-none uppercase">{task.sku_code}</p>
                        <p className="text-[11px] text-slate-500 font-medium truncate max-w-[150px]">{task.product_name}</p>
                      </div>
                    </div>
                  </TableCell>
                   <TableCell className="text-center">
                    <div className="inline-block bg-slate-100 px-4 py-2 rounded-2xl font-black text-slate-900">
                       {task.priority}
                    </div>
                  </TableCell>

                   <TableCell className="text-center">
                    <div className="inline-block bg-slate-100 px-4 py-2 rounded-2xl font-black text-slate-900">
                       {task.work_type}
                    </div>
                  </TableCell>
                  <TableCell className="text-center">
                    <div className="inline-block bg-slate-100 px-4 py-2 rounded-2xl font-black text-slate-900">
                       {task.completed_qty} / {task.assigned_qty}
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center gap-2 text-slate-500 italic text-[11px] max-w-[200px]">
                      <MessageSquare size={12} className={task.latest_worker_remark ? "text-blue-500" : "text-slate-300"} />
                      <span className="truncate">{task.latest_worker_remark?.replace("[Worker Note]: ", "") || "No remarks"}</span>
                    </div>
                  </TableCell>
                  <TableCell className="pr-8 text-right">
                    <div className="flex flex-col items-end gap-2 font-black">
                      <div className="flex items-center gap-1.5 text-slate-700 text-xs">
                        <Clock size={12} className={task.is_currently_active ? "text-blue-500" : "text-slate-400"} />
                        {task.total_time_formatted}
                      </div>
                      <Badge className={`rounded-full px-3 py-1 text-[9px] uppercase tracking-widest border-none ${
                        task.status === "completed" ? "bg-emerald-500 text-white" : 
                        task.status === "in_progress" ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-400"
                      }`}>
                        {task.status}
                      </Badge>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ) : activeView === "worker_sla" ? (
        <WorkerSlaBoard tasks={tasks} />
      ) : (
  /* --- PRODUCTION INSIGHTS VIEW --- */
  <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-700">
    
    {/* 🗓️ 1. DYNAMIC DATE RANGE FILTER */}
    <div className="flex flex-col md:flex-row justify-between items-center gap-4 bg-white p-6 rounded-[2.5rem] border border-slate-100 shadow-sm">
      <div>
        <h3 className="text-lg font-black text-slate-900 tracking-tight">Factory Performance</h3>
        <p className="text-[10px] font-bold text-slate-400 uppercase">
          Range: <span className="text-blue-600">{timeRange}</span> 
          {selectedDept && <span className="ml-2 text-emerald-600">• Filtering: {selectedDept}</span>}
        </p>
      </div>
      
      <div className="flex items-center gap-3">
        {selectedDept && (
          <Button 
            variant="outline" 
            size="sm" 
            onClick={() => setSelectedDept(null)}
            className="rounded-xl border-slate-200 text-[9px] font-black uppercase h-8 px-4 hover:bg-slate-50"
          >
            Clear Filter
          </Button>
        )}
        <div className="flex items-center gap-2 bg-slate-50 p-2 rounded-2xl border border-slate-200">
          <Calendar size={14} className="ml-2 text-blue-600" />
          <select 
            value={timeRange} 
            onChange={(e: any) => setTimeRange(e.target.value)}
            className="text-[10px] font-black uppercase outline-none bg-transparent cursor-pointer pr-4 text-slate-700"
          >
            <option value="today">Today</option>
            <option value="week">This Week</option>
            <option value="month">This Month</option>
          </select>
        </div>
      </div>
    </div>

    {isSummaryLoading ? (
      <div className="flex flex-col items-center justify-center py-20 bg-white rounded-[3rem] border border-dashed border-slate-200">
        <Loader2 className="animate-spin text-blue-600 mb-4" size={40} />
        <p className="text-slate-400 font-black uppercase tracking-widest text-[10px] italic">Refreshing Analytics...</p>
      </div>
    ) : summaryData ? (
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        
        {/* 🏢 2. LEFT COLUMN: DEPARTMENT & WORKER DRILL-DOWN */}
        <div className="lg:col-span-2 space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {summaryData.department_metrics?.filter((d: any) => d.department).map((dept: any) => (
              <div 
                key={dept.department}
                onClick={() => setSelectedDept(selectedDept === dept.department ? null : dept.department)}
                className={`group p-8 rounded-[3rem] border transition-all duration-500 cursor-pointer relative ${
                  selectedDept === dept.department 
                    ? "bg-slate-900 text-white border-slate-900 shadow-2xl scale-[1.01]" 
                    : "bg-white border-slate-100 hover:border-blue-300 shadow-xl shadow-slate-200/40"
                }`}
              >
                <div className="flex justify-between items-start mb-6">
                  <div className={`p-3 rounded-2xl transition-colors ${selectedDept === dept.department ? "bg-blue-600 text-white shadow-lg shadow-blue-500/30" : "bg-blue-50 text-blue-600"}`}>
                    <Users size={20} />
                  </div>
                  <Badge className={`rounded-full border-none font-black text-[9px] uppercase tracking-widest ${selectedDept === dept.department ? "bg-blue-500/20 text-blue-400" : "bg-emerald-50 text-emerald-600"}`}>
                    {dept.efficiency_score}% Efficiency
                  </Badge>
                </div>

                <h4 className="text-2xl font-black tracking-tight mb-2">{dept.department}</h4>
                
                <div className="flex justify-between items-end">
                  <div>
                    <p className="text-[10px] font-bold text-slate-400 uppercase tracking-tighter">Avg Unit Speed</p>
                    <p className={`text-lg font-black ${selectedDept === dept.department ? "text-blue-400" : "text-blue-600"}`}>{dept.avg_time_per_unit}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-[10px] font-bold text-slate-400 uppercase tracking-tighter">Total Dept Units</p>
                    <p className="text-lg font-black">{dept.total_units}</p>
                  </div>
                </div>

                {/* 👷 WORKER LIST (Shown on click) */}
                {selectedDept === dept.department && (
                  <div className="mt-8 pt-8 border-t border-slate-800 space-y-4 animate-in slide-in-from-top-4 duration-500">
                    <p className="text-[10px] font-black uppercase text-blue-400 tracking-widest">Team Performance</p>
                    {dept.workers?.map((worker: any) => (
                      <div key={worker.name} className="flex justify-between items-center bg-slate-800/40 p-4 rounded-[1.5rem] border border-slate-800">
                        <div className="flex items-center gap-3">
                          <div className="h-8 w-8 rounded-full bg-blue-500/20 text-blue-400 flex items-center justify-center font-black text-xs">{worker.name[0]}</div>
                          <div>
                            <p className="text-xs font-black">{worker.name}</p>
                            <p className="text-[9px] text-slate-500 font-bold uppercase">Speed: {worker.speed}</p>
                          </div>
                        </div>
                        <div className="text-right">
                          <p className="text-sm font-black text-emerald-400">{worker.units}</p>
                          <p className="text-[8px] text-slate-500 uppercase font-bold">Units</p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* 📦 3. RIGHT COLUMN: DYNAMIC TOP SKUs */}
        <div className="bg-white p-8 rounded-[3rem] shadow-2xl border border-slate-100 h-fit sticky top-8">
          <div className="flex justify-between items-center mb-8">
            <h3 className="text-xl font-black text-slate-900 flex items-center gap-3 text-purple-600">
              <Package size={24} />
              {selectedDept ? `${selectedDept} Top SKUs` : "Global Top SKUs"}
            </h3>
            {selectedDept && <Badge className="bg-purple-50 text-purple-600 border-none font-black text-[8px]">FILTERED</Badge>}
          </div>

          <div className="space-y-6">
            {/* 🚀 Filter Logic applied here */}
            {summaryData.top_skus
              ?.filter((sku: any) => !selectedDept || sku.department === selectedDept)
              .slice(0, 5) // Show top 5 for that category
              .map((sku: any, index: number) => (
                <div key={sku.code} className="flex items-center gap-4 group animate-in fade-in duration-500">
                  <div className="h-12 w-12 rounded-xl bg-slate-100 overflow-hidden border border-slate-200 flex-shrink-0">
                    {sku.image ? (
                      <img src={sku.image} alt="" className="h-full w-full object-cover group-hover:scale-110 transition-transform duration-500" />
                    ) : (
                      <div className="flex items-center justify-center h-full text-slate-300"><ImageIcon size={20} /></div>
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-black text-slate-900 text-[11px] uppercase truncate">{sku.code}</p>
                    <p className="text-[10px] text-slate-500 font-medium truncate">{sku.name}</p>
                    <div className="h-1.5 w-full bg-slate-100 rounded-full mt-2">
                      <div 
                        className="h-full bg-purple-500 rounded-full transition-all duration-1000"
                        style={{ width: `${(sku.volume / summaryData.top_skus[0].volume) * 100}%` }}
                      />
                    </div>
                  </div>
                  <div className="text-right">
                    <p className="font-black text-slate-900 text-sm">{sku.volume}</p>
                    <p className="text-[9px] font-bold text-slate-400 uppercase tracking-tighter">Units</p>
                  </div>
                </div>
              ))}
            
            {/* Empty state for filter */}
            {summaryData.top_skus?.filter((sku: any) => !selectedDept || sku.department === selectedDept).length === 0 && (
                <div className="py-10 text-center text-slate-400 italic text-xs font-bold uppercase">
                  No SKUs found for this department
                </div>
            )}
          </div>
          
          <div className="mt-8 pt-6 border-t border-slate-50">
            <p className="text-[10px] text-slate-400 font-black uppercase text-center leading-relaxed italic">
              {selectedDept ? `Prioritizing ${selectedDept} workflow` : "Showing high volume factory items"}
            </p>
          </div>
        </div>
      </div>
    ) : (
      <div className="text-center py-20 bg-white rounded-[3rem] border border-dashed text-slate-400 italic">No production data available for this range.</div>
    )}
  </div>
)}
      {/* 🛠️ EDIT DIALOG - Stays outside the conditional view */}
      <Dialog open={isEditModalOpen} onOpenChange={setIsEditModalOpen}>
        <DialogContent className="max-w-md rounded-[2.5rem] p-8 border-none shadow-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-3 text-2xl font-black tracking-tight">
              <div className="p-2 bg-blue-50 rounded-xl text-blue-600"><Edit3 size={20} /></div>
              Manage Task
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-6 py-6">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="text-[10px] font-black uppercase text-slate-400 ml-1">Assigned Qty</label>
                <Input type="number" value={editData.assigned_qty} onChange={(e) => setEditData({...editData, assigned_qty: parseInt(e.target.value)})} className="rounded-2xl bg-slate-50 border-none h-12 font-black" />
              </div>
              <div className="space-y-2">
                <label className="text-[10px] font-black uppercase text-slate-400 ml-1">Completed Qty</label>
                <Input type="number" value={editData.completed_qty} onChange={(e) => setEditData({...editData, completed_qty: parseInt(e.target.value)})} className="rounded-2xl bg-slate-50 border-none h-12 font-black" />
              </div>
            </div>
            <div className="space-y-2">
              <label className="text-[10px] font-black uppercase text-slate-400 ml-1">Force Status Update</label>
              <select value={editData.status} onChange={(e) => setEditData({...editData, status: e.target.value})} className="w-full h-12 rounded-2xl bg-slate-50 border-none text-sm font-black px-4 outline-none appearance-none cursor-pointer">
                <option value="raised">Raised (Pending)</option>
                <option value="in_progress">In Progress (Live)</option>
                <option value="paused">Paused</option>
                <option value="completed">Mark as Completed</option>
              </select>
            </div>
          </div>
          <DialogFooter className="flex flex-col sm:flex-row gap-3">
            <Button variant="ghost" onClick={handleAdminDelete} disabled={isUpdating} className="text-red-500 hover:bg-red-50 rounded-2xl h-12 px-6 font-bold">
              <Trash2 size={18} className="mr-2" /> Delete Task
            </Button>
            <Button onClick={handleAdminUpdate} disabled={isUpdating} className="bg-slate-900 text-white hover:bg-blue-600 rounded-2xl h-12 px-8 font-black flex-1">
              {isUpdating ? <Loader2 className="animate-spin mr-2" size={18} /> : <Save size={18} className="mr-2" />} Save Changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function StatCard({ label, value, icon, subText }: { label: string, value: any, icon: any, subText: string }) {
  return (
    <div className="bg-white p-8 rounded-[2.5rem] shadow-xl shadow-slate-200/40 border border-slate-100 flex flex-col justify-between group hover:border-blue-100 transition-all">
      <div className="flex justify-between items-start mb-4">
        <div className="p-3 bg-slate-50 rounded-2xl group-hover:bg-blue-50 transition-colors">{icon}</div>
        <ChevronRight size={16} className="text-slate-200" />
      </div>
      <div>
        <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">{label}</h4>
        <p className="text-4xl font-black text-slate-900 tracking-tighter tabular-nums">{value}</p>
        <p className="text-[10px] font-bold text-slate-400 mt-2 uppercase">{subText}</p>
      </div>
    </div>
  );
}