"use client";

import React, { useState } from "react";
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
  MessageSquare, Trash2, Save, Edit3, Loader2
} from "lucide-react";
import { formatDateGlobal } from "@/components/ui/GlobalDateFormat";
import { ProductionTaskServices } from "@/middleware/services/worker-tasks/productionTaskServices";
import { toast } from "sonner"; // Assuming you use sonner for notifications

interface AdminMonitoringProps {
  tasks: any[];
  onRefresh: () => void;
}

export default function AdminMonitoring({ tasks, onRefresh }: AdminMonitoringProps) {
  const [searchTerm, setSearchTerm] = useState("");
  const [isUpdating, setIsUpdating] = useState(false);
  
  // Management Dialog State
  const [selectedTask, setSelectedTask] = useState<any>(null);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [editData, setEditData] = useState({ status: "", assigned_qty: 0, completed_qty: 0 });

  // 🔍 Filter tasks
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
      {/* 🚀 QUICK STATS OVERVIEW */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
        <StatCard label="Live Workers" value={tasks.filter(t => t.is_currently_active).length} icon={<Activity className="text-emerald-500 animate-pulse" />} subText="Active right now" />
        <StatCard label="Total Tasks" value={tasks.length} icon={<Package className="text-blue-500" />} subText="Across all workers" />
        <StatCard label="Completed" value={tasks.filter(t => t.status === 'completed').length} icon={<CheckCircle2 className="text-emerald-500" />} subText="Finished batches" />
        <StatCard label="Total Units" value={tasks.reduce((acc, t) => acc + t.assigned_qty, 0)} icon={<Timer className="text-purple-500" />} subText="Target volume" />
      </div>

      <div className="bg-white rounded-[3rem] shadow-2xl shadow-slate-200/50 border border-slate-100 overflow-hidden">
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
                    <div className="h-10 w-10 rounded-xl bg-slate-900 text-white flex items-center justify-center font-black text-sm group-hover:bg-blue-600 transition-colors shadow-lg shadow-slate-200">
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
                    <div className="h-12 w-12 rounded-xl bg-slate-100 overflow-hidden border border-slate-200 flex-shrink-0">
                      {task.image_url ? <img src={task.image_url} alt="" className="h-full w-full object-cover" /> : <div className="flex items-center justify-center h-full text-slate-300"><ImageIcon size={18} /></div>}
                    </div>
                    <div className="space-y-0.5">
                      <p className="font-black text-slate-900 leading-none uppercase">{task.sku_code}</p>
                      <p className="text-[11px] text-slate-500 font-medium truncate max-w-[150px]">{task.product_name}</p>
                    </div>
                  </div>
                </TableCell>

                <TableCell className="text-center">
                  <div className="inline-block bg-slate-100 px-4 py-2 rounded-2xl">
                     <span className="text-lg font-black text-slate-900">{task.completed_qty}</span>
                     <span className="text-slate-400 font-bold mx-1">/</span>
                     <span className="text-lg font-black text-slate-400">{task.assigned_qty}</span>
                  </div>
                </TableCell>

                <TableCell>
                  <div className="flex items-center gap-2 text-slate-500 italic text-[11px] max-w-[200px]">
                    <MessageSquare size={12} className={task.latest_worker_remark ? "text-blue-500" : "text-slate-300"} />
                    <span className="truncate">{task.latest_worker_remark ? task.latest_worker_remark.replace("[Worker Note]: ", "") : "No remarks"}</span>
                  </div>
                </TableCell>

                <TableCell className="pr-8 text-right">
                   <div className="flex flex-col items-end gap-2">
                      <div className="flex items-center gap-1.5 font-mono font-black text-slate-700 text-xs">
                        <Clock size={12} className={task.is_currently_active ? "text-blue-500" : "text-slate-400"} />
                        {task.total_time_formatted}
                      </div>
                      <Badge className={`rounded-full px-3 py-1 font-black text-[9px] uppercase tracking-widest border-none ${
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

      {/* 🛠️ ADMIN TASK MANAGEMENT DIALOG */}
      <Dialog open={isEditModalOpen} onOpenChange={setIsEditModalOpen}>
        <DialogContent className="max-w-md rounded-[2.5rem] p-8 border-none shadow-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-3 text-2xl font-black tracking-tight">
              <div className="p-2 bg-blue-50 rounded-xl text-blue-600"><Edit3 size={20} /></div>
              Manage Production
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-6 py-6">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="text-[10px] font-black uppercase text-slate-400 ml-1">Assigned Qty</label>
                <Input 
                  type="number" 
                  value={editData.assigned_qty} 
                  onChange={(e) => setEditData({...editData, assigned_qty: parseInt(e.target.value)})}
                  className="rounded-2xl bg-slate-50 border-none h-12 font-black text-lg focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div className="space-y-2">
                <label className="text-[10px] font-black uppercase text-slate-400 ml-1">Completed Qty</label>
                <Input 
                  type="number" 
                  value={editData.completed_qty} 
                  onChange={(e) => setEditData({...editData, completed_qty: parseInt(e.target.value)})}
                  className="rounded-2xl bg-slate-50 border-none h-12 font-black text-lg focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-[10px] font-black uppercase text-slate-400 ml-1">Force Status Update</label>
              <select 
                value={editData.status}
                onChange={(e) => setEditData({...editData, status: e.target.value})}
                className="w-full h-12 rounded-2xl bg-slate-50 border-none text-sm font-black px-4 outline-none appearance-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
              >
                <option value="raised">Raised (Pending)</option>
                <option value="in_progress">In Progress (Live)</option>
                <option value="paused">Paused</option>
                <option value="completed">Mark as Completed</option>
              </select>
            </div>
          </div>

          <DialogFooter className="flex flex-col sm:flex-row gap-3">
            <Button 
              variant="ghost" 
              onClick={handleAdminDelete} 
              disabled={isUpdating}
              className="text-red-500 hover:bg-red-50 hover:text-red-600 rounded-2xl h-12 px-6 font-bold"
            >
              <Trash2 size={18} className="mr-2" /> Delete Task
            </Button>
            <Button 
              onClick={handleAdminUpdate} 
              disabled={isUpdating}
              className="bg-slate-900 text-white hover:bg-blue-600 rounded-2xl h-12 px-8 font-black flex-1 shadow-lg shadow-slate-200"
            >
              {isUpdating ? <Loader2 className="animate-spin mr-2" size={18} /> : <Save size={18} className="mr-2" />}
              Save Changes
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