"use client";

import { useState, useEffect, useMemo } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { 
  Timer, Play, CheckCircle, Info, Maximize2, 
  Package, PauseCircle, Activity, CalendarDays, FastForward 
} from "lucide-react";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";

// ✅ Global date format requested
export function formatDateGlobal(date: string | Date | null | undefined) {
  if (!date) return "N/A";
  const d = typeof date === "string" ? new Date(date) : date;
  if (isNaN(d.getTime())) return "N/A";
  const day = d.getDate().toString().padStart(2, "0");
  const monthShort = d.toLocaleString("en-US", { month: "short" });
  const year = d.getFullYear();
  return `${day} ${monthShort}, ${year}`; 
}

export default function WorkerTaskCard({ task, onUpdateStatus, isUpdating }: any) {
  const [elapsedTime, setElapsedTime] = useState(0);
  const [remark, setRemark] = useState("");
  
  const isInProgress = task.status === "in_progress";
  // Task is resumable if it was previously started but is currently "paused" or "assigned"
  const isPaused = task.status === "paused" || (task.status === "assigned" && task.current_session_start === null);

  // ⏱️ FIXED STOPWATCH LOGIC
  useEffect(() => {
    let interval: NodeJS.Timeout;

    if (isInProgress && task.current_session_start) {
      const calculateTime = () => {
        // Fix: Force parsing as a local date string to avoid the 5.5 hour offset
        const isoString = task.current_session_start;
        const startTime = new Date(isoString).getTime();
        const now = new Date().getTime();
        
        // Difference in seconds
        const diff = Math.floor((now - startTime) / 1000);
        setElapsedTime(diff > 0 ? diff : 0);
      };

      calculateTime(); 
      interval = setInterval(calculateTime, 1000);
    } else {
      setElapsedTime(0);
    }

    return () => clearInterval(interval);
  }, [isInProgress, task.current_session_start]);

  const timeDisplay = useMemo(() => {
    const hrs = Math.floor(elapsedTime / 3600);
    const mins = Math.floor((elapsedTime % 3600) / 60);
    const secs = elapsedTime % 60;
    
    const parts = [mins.toString().padStart(2, '0'), secs.toString().padStart(2, '0')];
    if (hrs > 0) parts.unshift(hrs.toString().padStart(2, '0'));
    
    return parts.join(':');
  }, [elapsedTime]);

  return (
    <div className={`bg-white rounded-[2.5rem] border transition-all duration-300 overflow-hidden flex flex-col shadow-xl ${
      isInProgress ? 'border-blue-500 ring-4 ring-blue-500/10' : 'border-slate-100'
    }`}>
      
      {/* 🖼️ IMAGE SECTION */}
      <div className="relative h-80 w-full bg-slate-100 overflow-hidden">
        {task.image_url ? (
          <Dialog>
            <DialogTrigger asChild>
              <div className="relative h-full w-full cursor-zoom-in group">
                <img src={task.image_url} className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-110" alt="SKU" />
                <div className="absolute inset-0 bg-black/20 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-all">
                  <div className="bg-white/90 backdrop-blur-md p-4 rounded-full shadow-2xl scale-75 group-hover:scale-100 transition-transform">
                    <Maximize2 className="text-slate-900" size={28} />
                  </div>
                </div>
              </div>
            </DialogTrigger>
            <DialogContent className="max-w-[95vw] md:max-w-3xl p-0 bg-transparent border-none">
              <img src={task.image_url} className="w-full h-auto rounded-[2rem] shadow-2xl" alt="Full view" />
            </DialogContent>
          </Dialog>
        ) : (
          <div className="h-full w-full flex flex-col items-center justify-center text-slate-300 gap-2">
            <Package size={80} strokeWidth={1} />
            <span className="text-[10px] font-black uppercase tracking-widest">No Reference Image</span>
          </div>
        )}

        <div className="absolute top-6 left-6 flex gap-2">
          <Badge className={`${isInProgress ? 'bg-blue-600 animate-pulse' : 'bg-slate-900'} text-white border-none px-5 py-1.5 rounded-full shadow-lg font-bold text-[10px] uppercase tracking-wider`}>
            {task.status?.replace('_', ' ')}
          </Badge>
        </div>
        
        <div className="absolute bottom-6 right-6 bg-slate-900/90 backdrop-blur-xl px-6 py-3 rounded-[1.5rem] shadow-2xl flex items-center gap-4 border border-white/10 text-white">
          <div className="text-center">
            <p className="text-[8px] font-black text-blue-400 uppercase leading-none mb-1 tracking-widest">Target Units</p>
            <p className="text-3xl font-black leading-none tracking-tighter tabular-nums">{task.assigned_qty}</p>
          </div>
        </div>
      </div>

      <div className="p-8 flex-grow flex flex-col space-y-6">
        <div className="flex justify-between items-start gap-4">
          <div className="space-y-1">
            <h2 className="text-3xl font-black text-slate-900 tracking-tighter uppercase leading-none">{task.sku_code}</h2>
            <p className="text-sm text-slate-500 font-bold uppercase truncate max-w-[220px]">{task.product_name}</p>
          </div>
          
          {isInProgress && (
            <div className="flex flex-col items-end">
              <div className="flex items-center gap-2 text-blue-600 mb-1">
                <Activity size={14} className="animate-bounce" />
                <span className="text-[10px] font-black uppercase tracking-tighter">Live Session</span>
              </div>
              <div className="bg-slate-900 text-white px-4 py-2 rounded-xl font-mono font-black text-2xl shadow-inner tabular-nums">
                {timeDisplay}
              </div>
            </div>
          )}
        </div>

        <div className="space-y-2">
          <label className="text-[10px] font-black uppercase text-slate-400 flex items-center gap-1.5 tracking-widest">
            <Info size={12} className="text-blue-500" /> Worker Remarks
          </label>
          <Input 
            placeholder="Log any notes here..."
            value={remark}
            onChange={(e) => setRemark(e.target.value)}
            className="rounded-2xl bg-slate-50 border-none h-14 text-sm font-medium focus:ring-2 focus:ring-blue-500 shadow-inner transition-all"
          />
        </div>

        <div className="pt-2">
          {!isInProgress ? (
            <Button 
              className={`w-full h-20 text-white rounded-[1.5rem] font-black text-xl shadow-xl active:scale-95 transition-all ${
                task.status === "paused" ? 'bg-amber-600 hover:bg-amber-700 shadow-amber-500/20' : 'bg-blue-600 hover:bg-blue-700 shadow-blue-500/20'
              }`}
              onClick={() => onUpdateStatus("in_progress", remark)}
              disabled={isUpdating}
            >
              {task.status === "paused" ? (
                <><FastForward size={28} className="mr-3 fill-current" /> RESUME WORK</>
              ) : (
                <><Play size={28} className="mr-3 fill-current" /> START WORK</>
              )}
            </Button>
          ) : (
            <div className="flex gap-3 h-20">
              <Button 
                variant="outline"
                className="w-1/3 h-full border-2 border-slate-200 rounded-[1.5rem] font-black text-slate-400 hover:bg-slate-50 transition-all active:scale-[0.97]"
                onClick={() => onUpdateStatus("paused", remark)}
                disabled={isUpdating}
              >
                <PauseCircle size={24} className="mr-2" /> PAUSE
              </Button>
              <Button 
                className="flex-1 h-full bg-emerald-600 hover:bg-emerald-700 text-white rounded-[1.5rem] font-black text-xl shadow-xl shadow-emerald-500/20 active:scale-95 transition-all"
                onClick={() => onUpdateStatus("completed", remark)}
                disabled={isUpdating}
              >
                <CheckCircle size={28} className="mr-3" /> FINISH
              </Button>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between pt-4 border-t border-slate-50 text-[10px] font-bold text-slate-400 uppercase tracking-widest">
           <div className="flex items-center gap-1.5">
             <CalendarDays size={14} className="text-slate-300" />
             Assigned: {formatDateGlobal(task.created_at)}
           </div>
           {task.ticket_id && <div>ID #{task.ticket_id}</div>}
        </div>
      </div>
    </div>
  );
}