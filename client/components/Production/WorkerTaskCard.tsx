"use client";

import { useState, useEffect, useMemo } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { 
  Play, CheckCircle, Info, Maximize2, 
  Package, PauseCircle, Activity, CalendarDays, FastForward, Send 
} from "lucide-react";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { ProductionTaskServices } from "@/middleware/services/worker-tasks/productionTaskServices";
import { toast } from "sonner";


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
  const [isSendingRemark, setIsSendingRemark] = useState(false);
  
  const isInProgress = task.status === "in_progress";

  // ⏱️ STOPWATCH LOGIC
  useEffect(() => {
    let interval: NodeJS.Timeout;
    if (isInProgress && task.current_session_start) {
      const calculateTime = () => {
        const startTime = new Date(task.current_session_start).getTime();
        const now = new Date().getTime();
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

  // 🟢 NEW: Method to call the standalone Worker Remark API
 const handleSaveOnlyRemark = async () => {
  if (!remark.trim()) return;

  // ✅ Updated to use task.task_id
  if (!task || !task.task_id) {
    console.error("Task ID is missing in WorkerTaskCard", task);
    alert("System Error: Cannot identify this task.");
    return;
  }

  try {
    setIsSendingRemark(true);
    // ✅ Pass task.task_id explicitly
    await ProductionTaskServices.postWorkerRemark(task.task_id, remark);
    
    setRemark(""); 
    toast.success("Remark saved successfully");
  } catch (err) {
    console.error("API Error:", err);
    toast.error("Failed to save remark. Please check your connection.");
  } finally {
    setIsSendingRemark(false);
  }
};
  return (
    <div className={`bg-white rounded-[1.5rem] md:rounded-[2.5rem] border transition-all duration-300 overflow-hidden flex flex-col shadow-xl ${
      isInProgress ? 'border-blue-500 ring-2 md:ring-4 ring-blue-500/10' : 'border-slate-100'
    }`}>
      
      {/* 🖼️ IMAGE SECTION */}
      <div className="relative h-60 md:h-80 w-full bg-slate-100 overflow-hidden">
        {task.image_url ? (
          <Dialog>
            <DialogTrigger asChild>
              <div className="relative h-full w-full cursor-zoom-in group">
                <img src={task.image_url} className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-110" alt="SKU" />
                <div className="absolute inset-0 bg-black/20 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-all">
                  <div className="bg-white/90 backdrop-blur-md p-3 md:p-4 rounded-full shadow-2xl scale-75 group-hover:scale-100 transition-transform">
                    <Maximize2 className="text-slate-900" size={24} />
                  </div>
                </div>
              </div>
            </DialogTrigger>
            <DialogContent className="max-w-[95vw] md:max-w-3xl p-0 bg-transparent border-none">
              <img src={task.image_url} className="w-full h-auto rounded-[1.5rem] md:rounded-[2rem] shadow-2xl" alt="Full view" />
            </DialogContent>
          </Dialog>
        ) : (
          <div className="h-full w-full flex flex-col items-center justify-center text-slate-300 gap-2">
            <Package size={60} strokeWidth={1} />
            <span className="text-[8px] font-black uppercase tracking-widest text-center">No Reference Image</span>
          </div>
        )}

        <div className="absolute top-4 left-4 md:top-6 md:left-6 flex gap-2">
          <Badge className={`${isInProgress ? 'bg-blue-600 animate-pulse' : 'bg-slate-900'} text-white border-none px-3 md:px-5 py-1 md:py-1.5 rounded-full shadow-lg font-bold text-[8px] md:text-[10px] uppercase tracking-wider`}>
            {task.status?.replace('_', ' ')}
          </Badge>
        </div>
        
        <div className="absolute bottom-4 right-4 md:bottom-6 md:right-6 bg-slate-900/90 backdrop-blur-xl px-4 md:px-6 py-2 md:py-3 rounded-[1.2rem] md:rounded-[1.5rem] shadow-2xl flex items-center gap-3 md:gap-4 border border-white/10 text-white">
          <div className="text-center">
            <p className="text-[7px] md:text-[8px] font-black text-blue-400 uppercase leading-none mb-1 tracking-widest">Target</p>
            <p className="text-xl md:text-3xl font-black leading-none tracking-tighter tabular-nums">{task.assigned_qty}</p>
          </div>
        </div>
      </div>

      <div className="p-5 md:p-8 flex-grow flex flex-col space-y-4 md:space-y-6">
        <div className="flex justify-between items-start gap-3">
          <div className="space-y-1 overflow-hidden">
            <h2 className="text-xl md:text-3xl font-black text-slate-900 tracking-tighter uppercase leading-none truncate">{task.sku_code}</h2>
            <p className="text-[10px] md:text-sm text-slate-500 font-bold uppercase truncate max-w-[150px] md:max-w-[220px]">{task.product_name}</p>
          </div>
          
          {isInProgress && (
            <div className="flex flex-col items-end shrink-0">
              <div className="bg-slate-900 text-white px-3 py-1.5 md:px-4 md:py-2 rounded-xl font-mono font-black text-lg md:text-2xl shadow-inner tabular-nums">
                {timeDisplay}
              </div>
            </div>
          )}
        </div>

        {/* 📝 UPDATED REMARKS SECTION WITH SEND BUTTON */}
        <div className="space-y-1.5">
          <label className="text-[9px] md:text-[10px] font-black uppercase text-slate-400 flex items-center gap-1.5 tracking-widest">
            <Info size={10} className="text-blue-500" /> Session Remarks
          </label>
          <div className="flex gap-2">
            <Input 
              placeholder="Type notes here..."
              value={remark}
              onChange={(e) => setRemark(e.target.value)}
              className="rounded-xl bg-slate-50 border-none h-11 md:h-14 text-sm font-medium focus:ring-2 focus:ring-blue-500 shadow-inner flex-1"
            />
            <Button 
              size="icon"
              disabled={!remark.trim() || isSendingRemark}
              onClick={handleSaveOnlyRemark}
              className="h-11 w-11 md:h-14 md:w-14 bg-slate-900 hover:bg-slate-800 rounded-xl md:rounded-2xl shrink-0"
            >
              <Send size={18} className={isSendingRemark ? "animate-pulse" : ""} />
            </Button>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="pt-2">
          {!isInProgress ? (
            <Button 
              className={`w-full h-16 md:h-20 text-white rounded-[1rem] md:rounded-[1.5rem] font-black text-lg md:text-xl shadow-xl active:scale-95 transition-all ${
                task.status === "paused" ? 'bg-amber-600 hover:bg-amber-700 shadow-amber-500/20' : 'bg-blue-600 hover:bg-blue-700 shadow-blue-500/20'
              }`}
              onClick={() => onUpdateStatus("in_progress", remark)}
              disabled={isUpdating}
            >
              {task.status === "paused" ? (
                <><FastForward size={24} className="mr-2 fill-current" /> RESUME</>
              ) : (
                <><Play size={24} className="mr-2 fill-current" /> START</>
              )}
            </Button>
          ) : (
            <div className="flex gap-2 md:gap-3 h-16 md:h-20">
              <Button 
                variant="outline"
                className="w-[40%] h-full border-2 border-slate-200 rounded-[1rem] md:rounded-[1.5rem] font-black text-xs md:text-sm text-slate-400 hover:bg-slate-50 transition-all active:scale-[0.97]"
                onClick={() => onUpdateStatus("paused", remark)}
                disabled={isUpdating}
              >
                <PauseCircle size={20} className="mr-1 md:mr-2" /> PAUSE
              </Button>
              <Button 
                className="flex-1 h-full bg-emerald-600 hover:bg-emerald-700 text-white rounded-[1rem] md:rounded-[1.5rem] font-black text-lg md:text-xl shadow-xl shadow-emerald-500/20 active:scale-95 transition-all"
                onClick={() => onUpdateStatus("completed", remark)}
                disabled={isUpdating}
              >
                <CheckCircle size={24} className="mr-2 md:mr-3" /> FINISH
              </Button>
            </div>
          )}
        </div>

        <div className="flex flex-col md:flex-row items-center justify-between pt-4 border-t border-slate-50 text-[8px] md:text-[10px] font-bold text-slate-400 uppercase tracking-widest gap-2">
           <div className="flex items-center gap-1.5">
             <CalendarDays size={12} className="text-slate-300" />
             Assigned: {formatDateGlobal(task.created_at)}
           </div>
           {task.ticket_id && <div className="bg-slate-50 px-2 py-0.5 rounded">Order #{task.ticket_id}</div>}
        </div>
      </div>
    </div>
  );
}
