"use client";

import React, { useState } from "react";
import { 
  Table, TableBody, TableCell, TableHead, 
  TableHeader, TableRow 
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { 
  Clock, User, Package, PlayCircle, 
  Activity, Timer, ChevronRight, CheckCircle2, Search, ImageIcon 
} from "lucide-react";
import { formatDateGlobal } from "@/components/ui/GlobalDateFormat";

interface AdminMonitoringProps {
  tasks: any[];
  onRefresh: () => void;
}

export default function AdminMonitoring({ tasks, onRefresh }: AdminMonitoringProps) {
  const [searchTerm, setSearchTerm] = useState("");

  // 🔍 Filter tasks based on Worker Name or SKU Code
  const filteredTasks = tasks.filter((task) => 
    task.worker_name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    task.sku_code?.toLowerCase().includes(searchTerm.toLowerCase())
  );

  // 🔢 Stat Calculations based on filtered results
  const activeCount = filteredTasks.filter((t) => t.is_currently_active || t.status === "in_progress").length;
  const completedCount = filteredTasks.filter((t) => t.status === "completed").length;
  const totalUnits = filteredTasks.reduce((acc, t) => acc + t.assigned_qty, 0);

  return (
    <div className="space-y-8">
      {/* 🚀 QUICK STATS OVERVIEW */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
        <StatCard 
          label="Active Workers" 
          value={activeCount} 
          icon={<Activity className="text-emerald-500 animate-pulse" />} 
          subText="Live at station"
        />
        <StatCard 
          label="Filtered Tasks" 
          value={filteredTasks.length} 
          icon={<Package className="text-blue-500" />} 
          subText="Matching results"
        />
        <StatCard 
          label="Completed" 
          value={completedCount} 
          icon={<CheckCircle2 className="text-emerald-500" />} 
          subText="Batches finished"
        />
        <StatCard 
          label="Total Units" 
          value={totalUnits} 
          icon={<Timer className="text-purple-500" />} 
          subText="Target production"
        />
      </div>

      {/* 📊 MAIN MONITORING TABLE */}
      <div className="bg-white rounded-[3rem] shadow-2xl shadow-slate-200/50 border border-slate-100 overflow-hidden">
        <div className="p-8 border-b border-slate-50 flex flex-col md:flex-row justify-between items-center gap-4">
          <h2 className="text-xl font-black text-slate-900 tracking-tight flex items-center gap-2">
            <div className="h-2 w-2 rounded-full bg-blue-600" />
            Production Monitoring Feed
          </h2>

          {/* 🔍 SEARCH BAR */}
          <div className="relative w-full md:w-96">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
            <Input 
              placeholder="Search by Worker or SKU..." 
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
              <TableHead className="font-black text-[10px] uppercase tracking-widest text-slate-400">Product Image & SKU</TableHead>
              <TableHead className="font-black text-[10px] uppercase tracking-widest text-slate-400 text-center">Batch Progress</TableHead>
              <TableHead className="font-black text-[10px] uppercase tracking-widest text-slate-400">Total Effort</TableHead>
              <TableHead className="font-black text-[10px] uppercase tracking-widest text-slate-400 pr-8">Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredTasks.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5} className="h-40 text-center text-slate-400 font-bold">
                  No tasks matching your search.
                </TableCell>
              </TableRow>
            ) : (
              filteredTasks.map((task) => (
                <TableRow key={task.id} className="group transition-colors hover:bg-slate-50/50 border-slate-50">
                  {/* WORKER IDENTITY */}
                  <TableCell className="pl-8 py-6">
                    <div className="flex items-center gap-4">
                      <div className="h-10 w-10 rounded-xl bg-slate-900 text-white flex items-center justify-center font-black text-sm shadow-md group-hover:bg-blue-600 transition-colors">
                        {task.worker_name?.[0]}
                      </div>
                      <div>
                        <p className="font-black text-slate-900 leading-none">{task.worker_name}</p>
                        <p className="text-[10px] text-slate-400 font-bold uppercase mt-1.5">
                          {formatDateGlobal(task.created_at)}
                        </p>
                      </div>
                    </div>
                  </TableCell>

                  {/* PRODUCT IMAGE & SKU */}
                  <TableCell>
                    <div className="flex items-center gap-4">
                      <div className="h-12 w-12 rounded-xl bg-slate-100 overflow-hidden border border-slate-200 flex-shrink-0">
                        {task.image_url ? (
                          <img src={task.image_url} alt="SKU" className="h-full w-full object-cover" />
                        ) : (
                          <div className="flex items-center justify-center h-full text-slate-300">
                            <ImageIcon size={20} />
                          </div>
                        )}
                      </div>
                      <div className="space-y-0.5">
                        <p className="font-black text-slate-900 leading-none uppercase">{task.sku_code}</p>
                        <p className="text-[11px] text-slate-500 font-medium truncate max-w-[180px]">
                          {task.product_name}
                        </p>
                      </div>
                    </div>
                  </TableCell>

                  {/* BATCH PROGRESS */}
                  <TableCell className="text-center">
                    <div className="inline-block bg-slate-100 px-4 py-2 rounded-2xl">
                       <span className="text-lg font-black text-slate-900">{task.completed_qty}</span>
                       <span className="text-slate-400 font-bold mx-1">/</span>
                       <span className="text-lg font-black text-slate-400">{task.assigned_qty}</span>
                    </div>
                  </TableCell>

                  {/* TIME EFFORT */}
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <div className={`p-1.5 rounded-lg ${task.is_currently_active ? 'bg-blue-100 text-blue-600' : 'bg-slate-100 text-slate-400'}`}>
                        <Clock size={16} />
                      </div>
                      <span className="font-mono font-black text-slate-700">
                        {task.total_time_formatted || "00m 00s"}
                      </span>
                    </div>
                  </TableCell>

                  {/* STATUS */}
                  <TableCell className="pr-8">
                    <div className="flex items-center justify-between">
                      <Badge className={`rounded-full px-4 py-1.5 font-black text-[9px] uppercase tracking-widest border-none shadow-sm ${
                        task.status === "completed" ? "bg-emerald-500 text-white" : 
                        task.status === "in_progress" ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-400"
                      }`}>
                        {task.status}
                      </Badge>
                      
                      {task.is_currently_active && (
                        <div className="flex items-center gap-1.5 text-emerald-500 ml-4">
                           <PlayCircle size={18} className="animate-pulse" />
                           <span className="text-[9px] font-black uppercase">Live</span>
                        </div>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

function StatCard({ label, value, icon, subText }: { label: string, value: any, icon: any, subText: string }) {
  return (
    <div className="bg-white p-8 rounded-[2.5rem] shadow-xl shadow-slate-200/40 border border-slate-100 flex flex-col justify-between">
      <div className="flex justify-between items-start mb-4">
        <div className="p-3 bg-slate-50 rounded-2xl">{icon}</div>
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