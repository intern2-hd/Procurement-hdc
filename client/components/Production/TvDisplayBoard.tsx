"use client";

import React, { useEffect, useRef } from 'react';
import { CheckCircle2, UserCircle, Package, Timer, Trophy, Sparkles, Hourglass } from "lucide-react";
import confetti from 'canvas-confetti';

interface TVProps {
  data: {
    assigned: any[];
    in_progress: any[];
    completed: any[];
  }
}

const colorMap: Record<string, string> = {
  blue: "bg-blue-600/20 border-blue-500 text-blue-400 shadow-[0_0_20px_rgba(37,99,235,0.2)]",
  amber: "bg-amber-600/20 border-amber-500 text-amber-400 shadow-[0_0_20px_rgba(245,158,11,0.2)]",
  green: "bg-emerald-600/20 border-emerald-500 text-emerald-400 shadow-[0_0_30px_rgba(16,185,129,0.3)]",
};

const ColumnHeader = ({ title, count, color, icon: Icon }: { title: string, count: number, color: string, icon?: any }) => (
  <div className={`mb-6 p-6 rounded-[2rem] border-b-4 flex justify-between items-center ${colorMap[color]}`}>
    <div className="flex items-center gap-3">
      {Icon && <Icon size={32} className="animate-bounce" />}
      <h2 className="text-4xl font-black uppercase tracking-tighter text-white italic">{title}</h2>
    </div>
    <span className="text-6xl font-mono font-black">{count}</span>
  </div>
);

export default function TVDisplayBoard({ data }: TVProps) {
  const prevCompletedCount = useRef(data.completed.length);

  // 🎉 Celebration Effect
  useEffect(() => {
    if (data.completed.length > prevCompletedCount.current) {
      confetti({
        particleCount: 150,
        spread: 70,
        origin: { y: 0.6 },
        colors: ['#10b981', '#fbbf24', '#ffffff']
      });
    }
    prevCompletedCount.current = data.completed.length;
  }, [data.completed.length]);

  const renderCard = (task: any, type: string, index: number) => {
    const isCompleted = type.includes('completed');
    return (
      <div 
        key={`${type}-${task.id}-${index}`} 
        className={`relative overflow-hidden p-5 rounded-[2.5rem] shadow-2xl flex gap-6 items-center w-full shrink-0 border transition-all duration-500 
          ${isCompleted 
            ? 'bg-gradient-to-r from-emerald-900/40 to-slate-900/90 border-emerald-500/50' 
            : 'bg-slate-900/90 border-slate-800'
          }`}
      >
        <div className={`h-28 w-28 rounded-3xl bg-slate-800 overflow-hidden border-2 flex-shrink-0 shadow-inner ${isCompleted ? 'border-emerald-500/50' : 'border-slate-700'}`}>
          {task.image && task.image !== "null" ? (
            <img src={task.image} className="h-full w-full object-cover" alt="product" referrerPolicy="no-referrer" />
          ) : (
            <div className="h-full w-full flex items-center justify-center text-slate-600">
              <Package size={40} />
            </div>
          )}
        </div>

        <div className="flex-1 min-w-0 text-left">
          <div className="flex flex-col mb-1">
            <span className={`text-3xl font-black uppercase leading-tight ${isCompleted ? 'text-emerald-400' : 'text-white'}`}>
              {task.worker}
            </span>
            {type.includes('assigned') && (
              <span className="bg-blue-600 text-white px-4 py-1 rounded-xl text-xl font-black w-max mt-2">
                QTY: {task.qty}
              </span>
            )}
          </div>
          <div className="flex flex-col items-start mt-2 gap-2 pr-2 w-full">
            <p className="text-2xl text-slate-400 font-bold italic flex items-center gap-2 max-w-full leading-tight">
              <Package size={20} className={isCompleted ? "text-emerald-500" : "text-blue-500"} shrink-0 /> <span>{task.sku}</span>
            </p>
            {isCompleted && task.total_effort_formatted && (
              <span className="bg-emerald-900/50 text-emerald-300 px-3 py-1 rounded-xl text-sm font-bold shrink-0 flex items-center gap-1 w-max">
                <Timer size={14} /> {task.total_effort_formatted}
              </span>
            )}
          </div>
        </div>
        
        {isCompleted && <CheckCircle2 className="text-emerald-500 shrink-0" size={60} />}
      </div>
    );
  };

  const renderActiveCard = (task: any, index: number) => (
    <div key={`active-card-${task.id}-${index}`} className="bg-slate-950 border-[6px] border-amber-500 p-8 rounded-[3.5rem] shadow-[0_0_60px_rgba(245,158,11,0.3)] relative flex flex-col items-center text-center shrink-0 w-full mb-12">
      <div className="absolute -top-6 bg-amber-500 text-black px-10 py-2 rounded-full font-black text-2xl animate-pulse uppercase tracking-tighter">Working</div>
      
      <div className="h-64 w-64 rounded-[3.5rem] bg-slate-900 mb-6 overflow-hidden border-4 border-amber-500/30 shadow-2xl">
         {task.image && task.image !== "null" ? (
           <img src={task.image} className="h-full w-full object-cover" referrerPolicy="no-referrer" />
         ) : (
           <div className="h-full w-full flex items-center justify-center text-slate-800"><UserCircle size={140}/></div>
         )}
      </div>

      <h3 className="text-6xl font-black text-white uppercase mb-2 tracking-tighter">{task.worker}</h3>
      <p className="text-3xl text-amber-200 font-black mb-8 italic">{task.sku}</p>
      
      <div className="flex flex-col gap-4 w-full">
        <div className="flex items-center justify-center gap-4 text-amber-400 font-mono text-5xl font-black bg-amber-950/50 px-10 py-6 rounded-[2.5rem] border border-amber-500/20 shadow-inner">
          <Hourglass size={48} className="animate-spin-slow" />
          <span>{task.total_effort_formatted}</span>
        </div>
        <div className="flex items-center justify-center gap-2 text-slate-500 font-bold uppercase tracking-widest text-sm">
          <Timer size={18} /> Started: {task.started_at}
        </div>
      </div>
    </div>
  );

  return (
    <div className="grid grid-cols-3 h-full gap-10 p-2 overflow-hidden">
      
      {/* 🟦 PENDING */}
      <div className="flex flex-col h-[calc(100vh-180px)] overflow-hidden">
        <ColumnHeader title="Pending Queue" count={data.assigned.length} color="blue" />
        <div className="relative flex-1 overflow-hidden no-scrollbar">
          <div className={`flex flex-col gap-6 ${data.assigned.length > 4 ? 'animate-scroll-vertical' : ''}`}>
            {data.assigned.map((t, i) => renderCard(t, 'assigned', i))}
            {data.assigned.length > 4 && data.assigned.map((t, i) => renderCard(t, 'assigned-dup', i))}
          </div>
        </div>
      </div>

      {/* 🟧 ACTIVE */}
      <div className="flex flex-col h-[calc(100vh-180px)] overflow-hidden">
        <ColumnHeader title="Active Now" count={data.in_progress.length} color="amber" icon={Sparkles} />
        <div className="relative flex-1 overflow-hidden no-scrollbar">
          <div className={`flex flex-col ${data.in_progress.length > 1 ? 'animate-scroll-vertical' : ''}`}>
            {data.in_progress.map((task, i) => renderActiveCard(task, i))}
            {data.in_progress.length > 1 && data.in_progress.map((task, i) => renderActiveCard(task, i + 100))}
          </div>
        </div>
      </div>

      {/* 🟩 COMPLETED */}
      <div className="flex flex-col h-[calc(100vh-180px)] overflow-hidden">
        <ColumnHeader title="Today Done" count={data.completed.length} color="green" icon={Trophy} />
        <div className="relative flex-1 overflow-hidden opacity-70 no-scrollbar">
          <div className={`flex flex-col gap-6 ${data.completed.length > 5 ? 'animate-scroll-vertical' : ''}`}>
            {data.completed.map((t, i) => renderCard(t, 'completed', i))}
            {data.completed.length > 5 && data.completed.map((t, i) => renderCard(t, 'completed-dup', i))}
          </div>
        </div>
      </div>

    </div>
  );
}