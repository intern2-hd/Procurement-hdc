"use client";

import React, { useState, useRef, useEffect } from "react";
// Added Plus and Layers icons
import { Send, User, Clock, MessageSquare, ShieldCheck, Activity, Plus, Layers } from "lucide-react";
import { toast } from "sonner";
import { useRouter } from "next/navigation"; // Added for routing
import { SocialTicketServices } from "@/middleware/services/project-house/SocialTicketServices";

interface Remark {
  id: number;
  text: string;
  created_at: string;
  user_name: string;
  user_email: string;
}

export default function SocialTicketThread({ ticketId, initialRemarks, onRefresh }: any) {
  const router = useRouter(); // Initialize router
  const [newRemark, setNewRemark] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [initialRemarks]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRemark.trim()) return;

    setIsSubmitting(true);
    try {
      await SocialTicketServices.addSocialRemark(ticketId, { remark_text: newRemark });
      toast.success("Remark posted");
      setNewRemark("");
      onRefresh(); 
    } catch (err: any) {
      toast.error("Failed to add remark");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="flex flex-col h-[650px] bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-[2.5rem] shadow-2xl overflow-hidden transition-all">
      
      {/* --- Updated Header --- */}
      <div className="px-8 py-6 border-b border-gray-100 dark:border-gray-800 bg-white/50 dark:bg-gray-900/50 backdrop-blur-md flex justify-between items-center z-10">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-blue-600 rounded-2xl shadow-lg shadow-blue-500/20">
            <MessageSquare size={20} className="text-white" />
          </div>
          <div>
            <h3 className="font-black text-gray-800 dark:text-white uppercase text-[11px] tracking-[0.2em]">Activity Log</h3>
            <p className="text-[10px] text-gray-400 font-bold uppercase tracking-wider">Collaboration Thread</p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {/* --- NEW: Sub-Ticket Button --- */}
          <button 
            onClick={() => router.push(`/project-house/add-social-ticket?parent_id=${ticketId}`)}
            className="flex items-center gap-2 px-4 py-2 bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 rounded-xl border border-blue-100 dark:border-blue-800 hover:bg-blue-600 hover:text-white transition-all group"
            title="Create Sub-Ticket"
          >
            <Plus size={14} className="group-hover:rotate-90 transition-transform" />
            <span className="text-[10px] font-black uppercase tracking-tight">Sub-Ticket</span>
          </button>

          <div className="flex items-center gap-2 bg-gray-50 dark:bg-gray-800 px-3 py-1.5 rounded-2xl border border-gray-100 dark:border-gray-700">
             <Activity size={12} className="text-emerald-500" />
             <span className="text-[10px] font-black text-gray-500 dark:text-gray-400 uppercase tracking-tighter">
               {initialRemarks.length} Updates
             </span>
          </div>
        </div>
      </div>

      {/* --- Remarks Feed --- */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto p-8 space-y-8 custom-scrollbar bg-gray-50/30 dark:bg-gray-950/20">
        {initialRemarks.length > 0 ? (
          initialRemarks.map((remark: Remark) => {
            const isSystem = remark.user_name === "System";
            
            return (
              <div key={remark.id} className={`flex gap-4 items-start ${isSystem ? 'opacity-80' : ''}`}>
                <div className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 border-2 transition-transform hover:scale-105 ${
                  isSystem 
                  ? 'bg-amber-50 border-amber-100 text-amber-600 dark:bg-amber-900/20 dark:border-amber-800' 
                  : 'bg-white border-gray-100 text-blue-600 dark:bg-gray-800 dark:border-gray-700 dark:text-blue-400 shadow-sm'
                }`}>
                  {isSystem ? <Activity size={20} /> : <User size={20} />}
                </div>

                <div className="flex flex-col gap-2 w-full">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className={`text-xs font-black tracking-tight ${isSystem ? 'text-amber-700 dark:text-amber-500' : 'text-gray-800 dark:text-gray-200'}`}>
                        {remark.user_name}
                      </span>
                      {!isSystem && <div className="w-1 h-1 rounded-full bg-gray-300" />}
                      <span className="text-[10px] text-gray-400 font-bold uppercase tracking-tighter">
                        {new Date(remark.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </div>
                  </div>

                  <div className={`p-4 rounded-[1.5rem] rounded-tl-none border transition-all ${
                    isSystem 
                    ? 'bg-amber-50/50 border-amber-100 dark:bg-amber-900/10 dark:border-amber-900/50 border-dashed' 
                    : 'bg-white dark:bg-gray-800 border-gray-100 dark:border-gray-700 shadow-sm'
                  }`}>
                    <p className={`text-sm leading-relaxed whitespace-pre-wrap ${
                      isSystem ? 'italic text-amber-800 dark:text-amber-600/90' : 'text-gray-600 dark:text-gray-300'
                    }`}>
                      {remark.text}
                    </p>
                  </div>
                  
                  <span className="text-[9px] text-gray-300 dark:text-gray-600 font-medium px-1">
                    {new Date(remark.created_at).toLocaleDateString()}
                  </span>
                </div>
              </div>
            );
          })
        ) : (
          <div className="h-full flex flex-col items-center justify-center space-y-4 opacity-40">
            <div className="p-6 bg-gray-100 dark:bg-gray-800 rounded-[2rem]">
              <MessageSquare size={48} className="text-gray-400" />
            </div>
            <p className="text-xs font-black uppercase tracking-[0.3em] text-gray-500">No History Found</p>
          </div>
        )}
      </div>

      {/* --- Input Block --- */}
      <div className="p-8 bg-white dark:bg-gray-900 border-t border-gray-100 dark:border-gray-800 shadow-[0_-10px_40px_rgba(0,0,0,0.02)]">
        <form onSubmit={handleSubmit} className="relative group">
          <textarea
            value={newRemark}
            onChange={(e) => setNewRemark(e.target.value)}
            placeholder="Write a message or update..."
            rows={2}
            className="w-full pl-6 pr-16 py-5 bg-gray-50 dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-[2rem] text-sm focus:ring-4 focus:ring-blue-500/5 focus:border-blue-500 outline-none transition-all dark:text-white resize-none"
          />
          <button
            type="submit"
            disabled={isSubmitting || !newRemark.trim()}
            className="absolute right-3 bottom-3 p-4 bg-blue-600 hover:bg-blue-700 text-white rounded-2xl disabled:opacity-50 disabled:scale-100 transition-all active:scale-90 shadow-xl shadow-blue-500/20 group-hover:translate-x-[-2px] group-hover:translate-y-[-2px]"
          >
            {isSubmitting ? (
              <div className="w-5 h-5 border-2 border-white/30 border-t-white animate-spin rounded-full" />
            ) : (
              <Send size={20} className="transform rotate-[-10deg]" />
            )}
          </button>
        </form>
        <p className="mt-3 text-[10px] text-gray-400 text-center font-medium">
          Press Enter to send or click the arrow button
        </p>
      </div>
    </div>
  );
}