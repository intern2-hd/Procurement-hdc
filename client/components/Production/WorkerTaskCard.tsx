"use client";

import { useState, useEffect, useMemo } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { 
  Play, CheckCircle, Info, Maximize2, 
  Package, PauseCircle, Activity, CalendarDays, 
  FastForward, Send, Timer, Zap 
} from "lucide-react";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { ProductionTaskServices } from "@/middleware/services/worker-tasks/productionTaskServices";
import { toast } from "sonner";

/**
 * Utility to format dates consistently across the app.
 */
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
  // 🟢 State for live ticking effort
  const [totalElapsedTime, setTotalElapsedTime] = useState(task.total_effort_seconds || 0);
  const [remark, setRemark] = useState("");
  const [isSendingRemark, setIsSendingRemark] = useState(false);

  const [isUpdatingQty, setIsUpdatingQty] = useState(false);

  const [progressQty, setProgressQty] = useState<string>(
  task.completed_qty ? String(task.completed_qty) : ""
);
  
  const isInProgress = task.status === "in_progress";

  /**
   * ⏱️ TOTAL EFFORT LIVE TIMER LOGIC
   * Calculates historical effort (from past sessions) + live session delta.
   */
  useEffect(() => {
    let interval: NodeJS.Timeout;
    
    // Reset state whenever task data refreshes from the API
    setTotalElapsedTime(task.total_effort_seconds || 0);

    if (isInProgress && task.current_session_start) {
      const updateTimer = () => {
        // Ensure string is parsed as UTC if no timezone offset is specified
        let startStr = String(task.current_session_start);
        if (!startStr.endsWith("Z") && !startStr.includes("+") && !startStr.includes("-", 10)) {
          startStr += "Z";
        }
        const sessionStartTime = new Date(startStr).getTime();
        const now = new Date().getTime();
        const sessionDiff = Math.max(Math.floor((now - sessionStartTime) / 1000), 0);
        
        // Base effort from past finished sessions
        const pastEffort = typeof task.accumulated_effort_seconds === "number"
          ? task.accumulated_effort_seconds
          : Math.max((task.total_effort_seconds || 0) - sessionDiff, 0);

        setTotalElapsedTime(pastEffort + sessionDiff);
      };

      updateTimer(); 
      interval = setInterval(updateTimer, 1000);
    }
    
    return () => clearInterval(interval);
  }, [isInProgress, task.current_session_start, task.total_effort_seconds, task.accumulated_effort_seconds]);

  /**
   * Formats raw seconds into a readable HHh MMm SSs string.
   */
  const totalEffortDisplay = useMemo(() => {
    const hrs = Math.floor(totalElapsedTime / 3600);
    const mins = Math.floor((totalElapsedTime % 3600) / 60);
    const secs = totalElapsedTime % 60;
    
    const hPart = hrs > 0 ? `${hrs.toString().padStart(2, '0')}h ` : "";
    return `${hPart}${mins.toString().padStart(2, '0')}m ${secs.toString().padStart(2, '0')}s`;
  }, [totalElapsedTime]);

  /**
   * Standalone method to save remarks without changing status
   */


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

const handleUpdateQty = async () => {

  if (!task?.task_id) {
    toast.error("Task ID missing");
    return;
  }

  try {

    setIsUpdatingQty(true);

    const qtyNumber = Number(progressQty);

    await ProductionTaskServices.updateTaskProgressQty(
      task.task_id,
      qtyNumber
    );

    // ✅ update local task qty instantly
    task.completed_qty = qtyNumber;

    toast.success("Progress updated");

  } catch (err: any) {

    console.error(err);

    toast.error(
      err?.body?.error ||
      "Failed to update quantity"
    );

  } finally {

    setIsUpdatingQty(false);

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

        {/* STATUS & PRIORITY BADGES */}
        <div className="absolute top-4 left-4 md:top-6 md:left-6 flex flex-col gap-2">
          <Badge className={`${isInProgress ? 'bg-blue-600 animate-pulse' : 'bg-slate-900'} text-white border-none px-3 md:px-5 py-1 md:py-1.5 rounded-full shadow-lg font-bold text-[8px] md:text-[10px] uppercase tracking-wider`}>
            {task.status?.replace('_', ' ')}
          </Badge>
          {task.priority && (
            <Badge className={`${task.priority === 'urgent' ? 'bg-red-600' : 'bg-amber-500'} text-white border-none px-2 py-0.5 rounded-md text-[8px] uppercase flex items-center gap-1 w-fit`}>
              {task.priority === 'urgent' && <Zap size={10} />}
              {task.priority}
            </Badge>
          )}
        </div>
        
        {/* TARGET QUANTITY DISPLAY */}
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
            <div className="flex items-center gap-2">
              <h2 className="text-xl md:text-2xl font-black text-slate-900 tracking-tighter uppercase leading-none ">{task.sku_code}</h2>
              <Badge variant="outline" className="text-[8px] uppercase border-slate-200 text-slate-400">{task.work_type}</Badge>
            </div>
            <p className="text-[10px] md:text-sm text-slate-500 font-bold uppercase truncate max-w-[150px] md:max-w-[220px]">{task.product_name}</p>
          </div>
          
          {/* ⏱️ TOTAL EFFORT DISPLAY */}
          <div className="flex flex-col items-end shrink-0">
            <div className={`flex items-center gap-2 px-3 py-1.5 md:px-4 md:py-2 rounded-xl font-mono font-black text-sm md:text-lg shadow-inner tabular-nums ${
              isInProgress ? 'bg-blue-600 text-white animate-pulse' : 'bg-slate-100 text-slate-600'
            }`}>
              <Timer size={16} />
              {totalEffortDisplay}
            </div>
            <p className="text-[7px] md:text-[9px] font-black text-slate-400 uppercase mt-1 tracking-widest">Total Effort</p>
          </div>
        </div>

        {/* 📝 REMARKS SECTION */}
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
              className="h-11 w-11 md:h-14 md:w-14 bg-slate-900 hover:bg-slate-800 rounded-xl md:rounded-2xl shrink-0 text-white"
            >
              <Send size={18} className={isSendingRemark ? "animate-pulse" : ""} />
            </Button>
          </div>
        </div>


        {/* 🔢 UPDATE PROGRESS QTY */}
<div className="space-y-2">

  <label className="text-[9px] md:text-[10px] font-black uppercase text-slate-400 tracking-widest">
    Update Completed Qty
  </label>

  <div className="flex gap-2">

    <Input
  type="number"
  inputMode="numeric"
  pattern="[0-9]*"
  max={task.assigned_qty}
  value={progressQty}
  onChange={(e) => setProgressQty(e.target.value)}
  placeholder="Qty"
  className="
    h-14 md:h-16
    rounded-2xl
    bg-slate-50 dark:bg-slate-800
    border-none
    shadow-inner

    text-center
    text-2xl
    md:text-3xl
    font-black

    focus:ring-2
    focus:ring-blue-500

    transition-all
    duration-300

    text-slate-900
    dark:text-white

    placeholder:text-slate-300
    dark:placeholder:text-slate-500
  "
/>

    <Button
      type="button"
      disabled={isUpdatingQty}
      onClick={handleUpdateQty}
      className="
        h-12 md:h-14
        px-6
        rounded-2xl
        bg-blue-600
        hover:bg-blue-700
        text-white
        font-black
        shadow-lg
        shadow-blue-500/20
        transition-all
        active:scale-95
      "
    >
      {isUpdatingQty ? "..." : "ADD"}
    </Button>

  </div>

</div>

        {/* 📊 PROGRESS INFO */}
       {/* 📊 PROGRESS INFO */}
<div className="bg-slate-50 dark:bg-slate-800 p-4 rounded-2xl space-y-3">

  {/* HEADER */}
  <div className="flex items-center justify-between">

    <div className="flex items-center gap-2">
      <Activity size={16} className="text-blue-500" />

      <span className="text-[10px] font-black text-slate-500 uppercase tracking-widest">
        Work Progress
      </span>
    </div>

    <span className="text-sm font-black text-slate-900 dark:text-white">
      {Number(progressQty || 0)} / {task.assigned_qty} {task.uom || "Nos"}
    </span>

  </div>

  {/* PROGRESS BAR */}
  <div className="w-full h-4 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">

    <div
      className="
        h-full
        bg-gradient-to-r
        from-blue-500
        to-emerald-500
        rounded-full
        transition-all
        duration-500
      "
      style={{
        width: `${
          Math.min(
            (Number(progressQty || 0) / task.assigned_qty) * 100,
            100
          )
        }%`
      }}
    />

  </div>

  {/* PERCENT */}
  <div className="text-right">

    <span className="text-xs font-black text-blue-600 dark:text-blue-400">

      {Math.min(
        Math.round(
          (Number(progressQty || 0) / task.assigned_qty) * 100
        ),
        100
      )}%

    </span>

  </div>

</div>

{/* 🔀 SEQUENTIAL FLOW TRACKER */}
{task.flow_type === "sequential" && task.sequence_info && (

  <div className="rounded-[1.5rem] border border-blue-100 bg-gradient-to-br from-blue-50 to-white p-4 md:p-5 shadow-sm">

    {/* HEADER */}
    <div className="flex items-center justify-between mb-4">

      <div>
        <p className="text-[10px] font-black uppercase tracking-[0.2em] text-blue-500">
          Production Sequence
        </p>

        <h3 className="text-xl font-black text-slate-900 leading-none mt-1">
          Step {task.sequence_info.current_step} / {task.sequence_info.total_steps}
        </h3>
      </div>

      {task.sequence_info.is_last_stage && (
        <div className="bg-emerald-500 text-white text-[10px] font-black uppercase px-3 py-2 rounded-full shadow-lg">
          Final Stage
        </div>
      )}

    </div>

    {/* STEP FLOW */}
    <div className="space-y-3">

      {/* PREVIOUS STEP */}
      {task.sequence_info.previous_step && (

        <div className="bg-white border border-slate-100 rounded-2xl p-4">

          <div className="flex items-center justify-between">

            <div className="space-y-1">

              <p className="text-[9px] uppercase font-black tracking-widest text-slate-400">
                Previous Worker
              </p>

              <h4 className="font-black text-slate-900 text-base">
                {task.sequence_info.previous_step.worker_name}
              </h4>

              <div className="flex items-center gap-2">

                <Badge className="bg-slate-900 text-white rounded-full px-2 py-0.5 text-[9px] uppercase">
                  {task.sequence_info.previous_step.status}
                </Badge>

              </div>

            </div>

            <div className="text-right">

              <p className="text-[9px] uppercase font-black text-slate-400 tracking-wider">
                Completed
              </p>

              <p className="text-2xl font-black text-blue-600 leading-none">
                {task.sequence_info.previous_step.completed_qty}
              </p>

              <p className="text-[10px] text-slate-400">
                / {task.sequence_info.previous_step.assigned_qty}
              </p>

            </div>

          </div>

        </div>

      )}

      {/* CURRENT STEP */}
      <div className="bg-blue-600 rounded-2xl p-4 text-white shadow-xl shadow-blue-500/20">

        <div className="flex items-center justify-between">

          <div>

            <p className="text-[9px] uppercase font-black tracking-widest text-blue-100">
              Current Stage
            </p>

            <h4 className="text-xl font-black">
              YOU
            </h4>

          </div>

          <div className="text-right">

            <p className="text-[9px] uppercase font-black text-blue-100">
              Progress
            </p>

            <p className="text-2xl font-black leading-none">
              {task.completed_qty || 0}
            </p>

            <p className="text-[10px] text-blue-100">
              / {task.assigned_qty}
            </p>

          </div>

        </div>

      </div>

      {/* NEXT STEP */}
      {task.sequence_info.next_step && (

        <div className="bg-white border border-slate-100 rounded-2xl p-4">

          <div className="flex items-center justify-between">

            <div className="space-y-1">

              <p className="text-[9px] uppercase font-black tracking-widest text-slate-400">
                Next Worker
              </p>

              <h4 className="font-black text-slate-900 text-base">
                {task.sequence_info.next_step.worker_name}
              </h4>

              <Badge className="bg-amber-500 text-white rounded-full px-2 py-0.5 text-[9px] uppercase">
                {task.sequence_info.next_step.status}
              </Badge>

            </div>

            <div className="text-right">

              <p className="text-[9px] uppercase font-black text-slate-400 tracking-wider">
                Waiting Qty
              </p>

              <p className="text-2xl font-black text-amber-500 leading-none">
                {task.sequence_info.next_step.completed_qty}
              </p>

              <p className="text-[10px] text-slate-400">
                / {task.sequence_info.next_step.assigned_qty}
              </p>

            </div>

          </div>

        </div>

      )}

    </div>

  </div>

)}

        

        {/* 🕹️ ACTION BUTTONS */}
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
                <><Play size={24} className="mr-2 fill-current" /> START WORK</>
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

        {/* 📅 FOOTER INFO */}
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
