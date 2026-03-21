"use client";

import React, { useState, useMemo } from "react";
import { 
  Clock, CheckCircle2, AlertCircle, Building2, 
  FileText, Truck, Timer, Search, XCircle,
  Filter, ArrowRightCircle, BarChart3
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

interface SLAMetrics {
  label: string;
  seconds: number;
  formatted: string;
  is_delayed: boolean;
}

interface SLAItem {
  id: number;
  gate_entry_no: string;
  vendor: string;
  status: string;
  in_time: string;
  total_cycle_time: string;
  metrics: {
    gate_to_upload: SLAMetrics;
    upload_to_grn: SLAMetrics;
    grn_to_booking: SLAMetrics;
  };
}

type FilterType = "all" | "delayed" | "digitization_pending" | "grn_pending" | "booking_pending" | "closed";

export default function GateEntrySLAMonitor({ data }: { data: SLAItem[] }) {
  const [searchTerm, setSearchTerm] = useState("");
  const [activeFilter, setActiveFilter] = useState<FilterType>("all");

  // 🧠 ADVANCED FILTERING LOGIC
  const filteredData = useMemo(() => {
    return data.filter((item) => {
      const matchesSearch = 
        item.vendor.toLowerCase().includes(searchTerm.toLowerCase()) ||
        item.gate_entry_no.toLowerCase().includes(searchTerm.toLowerCase());

      const isDigitizationPending = item.metrics.gate_to_upload.seconds === 0 && item.status !== "closed";
      const isGrnPending = item.metrics.gate_to_upload.seconds > 0 && item.metrics.upload_to_grn.seconds === 0 && item.status !== "closed";
      const isBookingPending = item.metrics.upload_to_grn.seconds > 0 && item.metrics.grn_to_booking.seconds === 0 && item.status !== "closed";
      const isDelayed = item.metrics.gate_to_upload.is_delayed || item.metrics.upload_to_grn.is_delayed || item.metrics.grn_to_booking.is_delayed;

      if (activeFilter === "delayed") return matchesSearch && isDelayed;
      if (activeFilter === "digitization_pending") return matchesSearch && isDigitizationPending;
      if (activeFilter === "grn_pending") return matchesSearch && isGrnPending;
      if (activeFilter === "booking_pending") return matchesSearch && isBookingPending;
      if (activeFilter === "closed") return matchesSearch && item.status === "closed";
      
      return matchesSearch;
    });
  }, [data, searchTerm, activeFilter]);

  return (
    <div className="space-y-8 animate-in fade-in duration-700">
      
      {/* 📊 ANALYTICS SUMMARY BOXES */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <SummaryCard 
          label="Inbound Queue" 
          value={data.length} 
          icon={<BarChart3 size={20} className="text-blue-600" />} 
          color="bg-blue-50"
        />
        <SummaryCard 
          label="Critical Delays" 
          value={data.filter(i => i.metrics.gate_to_upload.is_delayed || i.metrics.upload_to_grn.is_delayed).length} 
          icon={<AlertCircle size={20} className="text-red-500" />} 
          color="bg-red-50"
          pulse={data.some(i => i.metrics.gate_to_upload.is_delayed)}
        />
        <SummaryCard 
          label="GRN Efficiency" 
          value="92%" 
          icon={<CheckCircle2 size={20} className="text-emerald-500" />} 
          color="bg-emerald-50"
        />
        <SummaryCard 
          label="Avg. Lead Time" 
          value="2.4 Days" 
          icon={<Timer size={20} className="text-purple-500" />} 
          color="bg-purple-50"
        />
      </div>

      {/* 🛠️ INTERACTIVE CONTROL BAR */}
      <div className="bg-white p-6 rounded-[2.5rem] border border-slate-100 shadow-xl shadow-slate-200/50 flex flex-col gap-6">
        <div className="flex flex-col lg:flex-row justify-between items-center gap-4">
          <div className="relative w-full lg:w-96">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
            <Input 
              placeholder="Search Vendor or Gate Entry..." 
              className="pl-12 h-12 rounded-2xl bg-slate-50 border-none focus:ring-2 focus:ring-blue-500 font-medium"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>

          <div className="flex flex-wrap gap-2 overflow-x-auto pb-2 lg:pb-0">
  <FilterChip label="All Items" active={activeFilter === "all"} onClick={() => setActiveFilter("all")} count={data.length} />
  <FilterChip label="Delayed" color="red" active={activeFilter === "delayed"} onClick={() => setActiveFilter("delayed")} />
  <FilterChip label="Stuck at Gate" active={activeFilter === "digitization_pending"} onClick={() => setActiveFilter("digitization_pending")} />
  <FilterChip label="Waiting for GRN" active={activeFilter === "grn_pending"} onClick={() => setActiveFilter("grn_pending")} />
  <FilterChip label="Pending Booking" active={activeFilter === "booking_pending"} onClick={() => setActiveFilter("booking_pending")} />
</div>
        </div>
      </div>

      {/* 🚀 PROCESS ANALYTICS LIST */}
      <div className="space-y-6">
        {filteredData.length === 0 ? (
          <div className="bg-white rounded-[3rem] p-20 text-center border-2 border-dashed border-slate-100">
            <XCircle size={48} className="mx-auto text-slate-200 mb-4" />
            <p className="text-slate-400 font-black uppercase tracking-widest">No matching lead-times found</p>
          </div>
        ) : (
          filteredData.map((item) => (
            <div 
              key={item.id} 
              className="bg-white border border-slate-50 rounded-[3rem] p-8 shadow-xl shadow-slate-200/30 hover:shadow-blue-500/10 transition-all group"
            >
              <div className="flex flex-col xl:flex-row items-center gap-10">
                
                {/* 1. VENDOR IDENTIFICATION */}
                <div className="w-full xl:w-80 space-y-3">
                  <div className="flex items-center gap-3">
                    <span className="bg-slate-900 text-white text-[10px] font-black px-3 py-1 rounded-lg uppercase tracking-widest">
                      {item.gate_entry_no}
                    </span>
                    <Badge status={item.status} />
                  </div>
                  <h3 className="text-2xl font-black text-slate-900 uppercase leading-none group-hover:text-blue-600 transition-colors">
                    {item.vendor}
                  </h3>
                  <div className="flex items-center gap-2 text-slate-400 font-bold text-[10px] uppercase tracking-wider">
                    <Clock size={12} />
                    Inwarded: {new Date(item.in_time).toLocaleDateString()} at {new Date(item.in_time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </div>
                </div>

                {/* 2. THE PIPELINE VISUALIZATION */}
                <div className="flex-1 w-full flex items-center justify-between px-6">
                  <PipelineStep 
                    icon={<Building2 size={20} />} 
                  label="INVOICE UPLOADED" 
                    metric={item.metrics.gate_to_upload} 
                  />
                  <PipelineConnector isDelayed={item.metrics.upload_to_grn.is_delayed} isDone={item.metrics.upload_to_grn.seconds > 0} />
                  <PipelineStep 
                    icon={<FileText size={20} />} 
                    label="GRN Done" 
                    metric={item.metrics.upload_to_grn} 
                  />
                  <PipelineConnector isDelayed={item.metrics.grn_to_booking.is_delayed} isDone={item.metrics.grn_to_booking.seconds > 0} />
                  <PipelineStep 
                    icon={<Truck size={20} />} 
                    label="PB Booked" 
                    metric={item.metrics.grn_to_booking} 
                  />
                </div>

                {/* 3. FINAL CYCLE PERFORMANCE */}
                <div className="w-full xl:w-56 bg-slate-50 rounded-[2rem] p-8 flex flex-col items-center justify-center border border-slate-100 group-hover:bg-blue-50 transition-colors">
                  <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2">Total Cycle Time</span>
                  <div className="flex items-baseline gap-1">
                    <span className="text-3xl font-black text-slate-900 font-mono tracking-tighter">
                      {item.total_cycle_time === "00:00:00" ? "--" : item.total_cycle_time.split(' ')[0]}
                    </span>
                    <span className="text-xs font-black text-slate-400 uppercase">Elapsed</span>
                  </div>
                </div>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

/** 🛠️ ATOMIC UI COMPONENTS **/

function PipelineStep({ icon, label, metric }: any) {
  const isDone = metric.seconds > 0;
  return (
    <div className="flex flex-col items-center min-w-[100px] group/step">
      <div className={`w-16 h-16 rounded-[1.5rem] flex items-center justify-center transition-all duration-700 shadow-lg ${
        isDone 
          ? 'bg-emerald-500 text-white shadow-emerald-200 scale-100' 
          : metric.is_delayed 
            ? 'bg-red-50 text-red-500 border-2 border-red-100 animate-pulse' 
            : 'bg-slate-50 text-slate-300'
      }`}>
        {isDone ? <CheckCircle2 size={28} /> : icon}
      </div>
      <p className="text-[10px] font-black uppercase text-slate-500 mt-4 tracking-tighter">{label}</p>
      <span className={`text-[11px] font-mono font-black mt-1 ${metric.is_delayed ? 'text-red-500' : 'text-slate-400'}`}>
        {metric.formatted === "00:00:00" ? "IN-QUEUE" : metric.formatted}
      </span>
    </div>
  );
}

function PipelineConnector({ isDelayed, isDone }: any) {
  return (
    <div className="hidden lg:block flex-1 h-[3px] mx-4 rounded-full bg-slate-50 overflow-hidden relative">
      <div className={`absolute inset-0 transition-all duration-1000 ${isDone ? 'bg-emerald-500 w-full' : 'bg-slate-100 w-0'}`} />
      {isDelayed && !isDone && <div className="absolute inset-0 bg-red-400 animate-pulse" />}
    </div>
  );
}

function FilterChip({ label, active, onClick, color, count }: any) {
  return (
    <button 
      onClick={onClick}
      className={`px-5 h-10 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all border ${
        active 
          ? 'bg-slate-900 text-white border-slate-900 shadow-lg shadow-slate-200' 
          : 'bg-white text-slate-400 border-slate-100 hover:border-blue-200 hover:text-blue-500'
      }`}
    >
      {label} {count !== undefined && `(${count})`}
    </button>
  );
}

function SummaryCard({ label, value, icon, color, pulse }: any) {
  return (
    <div className={`p-6 rounded-[2rem] ${color} flex items-center gap-5 border border-white/50 shadow-sm`}>
      <div className={`h-12 w-12 rounded-2xl bg-white flex items-center justify-center shadow-sm ${pulse ? 'animate-bounce' : ''}`}>
        {icon}
      </div>
      <div>
        <p className="text-[10px] font-black text-slate-500 uppercase tracking-widest leading-none mb-1">{label}</p>
        <p className="text-2xl font-black text-slate-900">{value}</p>
      </div>
    </div>
  );
}

function Badge({ status }: { status: string }) {
  const isClosed = status?.toLowerCase() === "closed";
  return (
    <span className={`text-[9px] font-black px-3 py-1 rounded-lg uppercase border ${
      isClosed ? 'bg-emerald-500 text-white border-emerald-500' : 'bg-white text-blue-600 border-blue-100'
    }`}>
      {status}
    </span>
  );
}