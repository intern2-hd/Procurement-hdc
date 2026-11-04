"use client";

import React, { useState, useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { VisuallyHidden } from "@radix-ui/react-visually-hidden";
import { Badge } from "@/components/ui/badge";
import {
  Bell,
  BellOff,
  CheckCheck,
  Loader2,
  AlertTriangle,
  MessageSquare,
  Ticket,
  Clock,
  ChevronRight,
  Zap,
  Activity,
  Cpu,
  Orbit,
  Scan
} from "lucide-react";
import useAuthStore from "@/stores/authStore";
import { TicketNotificationServices } from "@/middleware/services/project-house/tikcetNotification";

const getRelativeTime = (date: Date) => {
  const diff = (Date.now() - date.getTime()) / 1000;
  if (diff < 60) return "SYNCED NOW";
  if (diff < 3600) return `${Math.floor(diff / 60)}M AGO`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}H AGO`;
  return date.toLocaleDateString([], { month: "short", day: "numeric" }).toUpperCase();
};

type NotificationItem = {
  id: number | string;
  title: string;
  message: string;
  read: boolean;
  timestamp: Date;
  eventType?: string;
  ticketId?: number | string;
  socialTicketId?: number | string;
  npdTicketId?: number | string;
};

export function NotificationDialog() {
  const router = useRouter();
  const token = useAuthStore((state) => state.token);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [systemStatus, setSystemStatus] = useState("STABLE");
  const [isSyncing,setIsSyncing] = useState(false);

  const unreadCount = useMemo(() => notifications.filter((n) => !n.read).length, [notifications]);

  const fetchNotifications = async (showLoading = true) => {
    if (!token) return;
    if (showLoading) setLoading(true);
    setSystemStatus("SCANNING");
    
    try {
      const res = await TicketNotificationServices.getNotificationsForUser();
      const data = res.notifications || [];
      const parsed: NotificationItem[] = data.map((n: any) => ({
        id: n.id,
        title: n.title ?? "ENCRYPTED DATA",
        message: n.message ?? "NO CONTENT",
        read: n.is_read ?? false,
        timestamp: new Date(n.created_at ?? Date.now()),
        eventType: n.event_type,
        ticketId: n.ticket_id,
        socialTicketId: n.social_ticket_id,
        npdTicketId: n.npd_ticket_id,
      }));
      setNotifications(parsed);
      setSystemStatus("STABLE");
    } catch (err) {
      setSystemStatus("ERROR");
    } finally {
      if (showLoading) setLoading(false);
    }
  };

  useEffect(() => {
    fetchNotifications();
    // 🌟 UPDATED: 10 Minute Interval (10 * 60 * 1000)
    const interval = setInterval(() => fetchNotifications(false), 600000);
    return () => clearInterval(interval);
  }, [token]);

  const handleAction = async (n: NotificationItem) => {
    if (!n.read) {
      setNotifications(prev => prev.map(item => item.id === n.id ? { ...item, read: true } : item));
      await TicketNotificationServices.markNotificationAsRead(Number(n.id));
    }

    if (n.npdTicketId || n.eventType?.includes("NPD")) {
      router.push(`/project-house/npd-tickets/${n.npdTicketId}`);
    } else if (n.socialTicketId || n.eventType?.includes("SOCIAL_REMARK_ADDED")) {
      router.push(`/project-house/Social-Ticket/${n.socialTicketId}`);
    } else if (n.ticketId) {
      router.push(`/project-house/sub_project/${n.ticketId}`);
    }
    setDialogOpen(false);
  };

  const handleManualRefresh = async()=>{
    setIsSyncing(true);
    await fetchNotifications(false);
    setTimeout(() => setIsSyncing(false), 1000);
  }

  return (
    <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
      <DialogTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="relative rounded-full transition-all duration-500 hover:bg-indigo-500/10 active:scale-90"
        >
          <Bell className={`h-5 w-5 transition-transform ${unreadCount > 0 ? "text-indigo-500 animate-pulse" : "text-slate-400"}`} />
          {unreadCount > 0 && (
            <div className="absolute -top-1 -right-1 flex h-5 w-5 items-center justify-center">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-indigo-400 opacity-75"></span>
              <span className="relative flex h-4 w-4 items-center justify-center rounded-full bg-indigo-600 text-[10px] font-black text-white">
                {unreadCount}
              </span>
            </div>
          )}
        </Button>
      </DialogTrigger>

      <DialogContent className="max-h-[85vh] min-h-[500px] w-[95vw] border-none bg-slate-950/80 p-0 shadow-[0_0_50px_-12px_rgba(99,102,241,0.5)] backdrop-blur-2xl sm:max-w-[520px] rounded-[2.5rem] overflow-hidden">
        
        {/* --- SCANNER --- */}
        <div className="absolute inset-0 pointer-events-none overflow-hidden opacity-20">
          <div className="absolute top-0 left-0 w-full h-[2px] bg-gradient-to-r from-transparent via-indigo-500 to-transparent animate-[scan_3s_linear_infinite]" />
        </div>

        {/* --- HEADER --- */}
        <div className="relative border-b border-indigo-500/20 bg-gradient-to-b from-indigo-500/10 to-transparent p-8">
          <div className="flex items-center justify-between relative z-10">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <div className="rounded-md bg-indigo-500/20 p-1">
                  <Cpu size={14} className="text-indigo-400" />
                </div>
                <span className="text-[10px] font-black tracking-[0.3em] text-indigo-400/80">NOTIFICATION INTERFACE v2.4</span>
              </div>
              <DialogTitle className="text-3xl font-black italic tracking-tighter text-white uppercase">
                TICKET_LOG
              </DialogTitle>
              <div className="flex items-center gap-3">
                <Badge variant="outline" className="border-emerald-500/30 bg-emerald-500/10 text-[9px] font-bold text-emerald-400">
                  SYSTEM_{systemStatus}
                </Badge>
                <span className="text-[10px] font-bold text-slate-500 tracking-widest">{unreadCount} UNREAD ENTRIES</span>
              </div>
            </div>
            
            <div className="flex items-center gap-3">
              <Button
                variant="ghost"
                onClick={() => {
                  setNotifications(prev => prev.map(n => ({ ...n, read: true })));
                  TicketNotificationServices.markAllNotificationsAsRead();
                }}
                className="h-14 w-14 rounded-2xl border border-indigo-500/20 bg-indigo-500/5 transition-all hover:bg-indigo-500/20 active:scale-95"
              >
                <CheckCheck className="text-indigo-400" size={24} />
              </Button>

              <Button
                variant="ghost"
                onClick={() => setDialogOpen(false)}
                className="h-14 w-14 rounded-2xl border border-red-500/20 bg-red-500/5 transition-all hover:bg-red-500/20 hover:border-red-500/40 group active:scale-95"
              >
                <div className="relative flex items-center justify-center">
                    <span className="absolute inset-0 rounded-full bg-red-500/20 animate-ping group-hover:block hidden" />
                    <svg 
                        width="24" height="24" viewBox="0 0 24 24" fill="none" 
                        stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" 
                        className="text-red-400 group-hover:text-red-500 transition-colors"
                    >
                        <line x1="18" y1="6" x2="6" y2="18"></line>
                        <line x1="6" y1="6" x2="18" y2="18"></line>
                    </svg>
                </div>
              </Button>
            </div>
          </div>
        </div>

        {/* --- SCROLL AREA --- */}
        {/* --- DATA STREAM (SCROLL AREA) --- */}
<ScrollArea className="h-[50vh] w-full px-1">
  <div className="space-y-4 py-6 pr-4"> {/* Added pr-4 for extra breathing room on the right */}
    {loading ? (
      <div className="flex flex-col items-center justify-center py-20">
        <Orbit className="h-12 w-12 animate-spin text-indigo-500/40" />
        <p className="mt-4 text-[10px] font-black tracking-[0.5em] text-indigo-400 uppercase">Decrypting...</p>
      </div>
    ) : notifications.length > 0 ? (
      notifications
        .sort((a, b) => Number(a.read) - Number(b.read) || b.timestamp.getTime() - a.timestamp.getTime())
        .map((n) => {
        const isSocial = n.eventType?.includes("SOCIAL_REMARK_ADDED");
        return (
          <div
            key={n.id}
            onClick={() => handleAction(n)}
            className={`group relative overflow-hidden rounded-[1.8rem] border p-5 transition-all duration-300 ${
              n.read
                ? "border-slate-800/50 bg-slate-900/20 opacity-40 grayscale hover:grayscale-0 hover:opacity-100"
                : "border-indigo-500/30 bg-indigo-500/5 shadow-[0_8px_32px_rgba(99,102,241,0.1)] hover:border-indigo-400 hover:bg-indigo-500/10"
            }`}
          >
            {!n.read && (
              <div className="absolute left-0 top-0 h-full w-[4px] bg-indigo-500 shadow-[0_0_15px_rgba(99,102,241,1)]" />
            )}

            <div className="flex items-start gap-4"> {/* Reduced gap slightly for more space */}
              {/* Icon Section */}
              <div className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border transition-transform duration-500 group-hover:rotate-[360deg] ${
                isSocial 
                  ? "border-amber-500/30 bg-amber-500/10 text-amber-400" 
                  : "border-indigo-500/30 bg-indigo-500/10 text-indigo-400"
              }`}>
                {isSocial ? <MessageSquare size={20} /> : <Ticket size={20} />}
              </div>

              {/* 🌟 Content Container: Use min-w-0 to allow internal shrinking 🌟 */}
              <div className="min-w-0 flex-1 flex flex-col gap-1">
                <div className="flex items-center justify-between w-full gap-2">
                  <span className={`text-[9px] font-black tracking-[0.2em] uppercase truncate ${isSocial ? "text-amber-500/80" : "text-indigo-500/80"}`}>
                    {isSocial ? "SOCIAL_CHANNEL" : "PROJECT_HUB"}
                  </span>
                  
                  {/* 🌟 Timestamp: Use shrink-0 to force it to be visible 🌟 */}
                  <div className="flex shrink-0 items-center gap-1.5 text-[9px] font-black text-slate-400 italic whitespace-nowrap bg-slate-900/40 px-2 py-0.5 rounded-md border border-slate-800/50">
                    <Clock size={10} className="text-indigo-400" />
                    {getRelativeTime(n.timestamp)}
                  </div>
                </div>

                <h4 className="truncate text-sm font-black tracking-tight text-white uppercase group-hover:text-indigo-300">
                  {n.title}
                </h4>
                <p className="line-clamp-2 text-[11px] font-medium leading-relaxed text-slate-400">
                  {n.message}
                </p>
              </div>

              <ChevronRight size={16} className="mt-4 shrink-0 text-slate-600 transition-transform group-hover:translate-x-1 group-hover:text-indigo-400" />
            </div>
          </div>
        );
      })
    ) : (
      <div className="flex flex-col items-center justify-center py-20 opacity-20 grayscale">
        <BellOff size={60} className="text-slate-500" />
        <p className="mt-6 text-[10px] font-black tracking-[1em] text-slate-400 uppercase">Void_Null</p>
      </div>
    )}
  </div>
</ScrollArea>

        {/* --- FOOTER --- */}
        {/* --- FUTURISTIC STATUS BAR (FOOTER) --- */}
<div className="border-t border-indigo-500/20 bg-indigo-500/5 p-6">
  <div className="flex items-center justify-between">
    <div className="flex items-center gap-4">
      <div className="flex flex-col">
        <span className="text-[8px] font-black text-slate-500 uppercase tracking-tighter">Connection_Load</span>
        <div className="mt-1 h-1.5 w-24 rounded-full bg-slate-800 overflow-hidden">
          <div 
            className={`h-full bg-indigo-500 transition-all duration-1000 ${isSyncing ? 'w-full animate-pulse' : 'w-2/3'}`} 
          />
        </div>
      </div>
      
      <div className="h-8 w-[1px] bg-indigo-500/20" />
      
      {/* 🌟 INTERACTIVE REFRESH BUTTON 🌟 */}
      <button 
        onClick={handleManualRefresh}
        disabled={isSyncing}
        className="flex items-center gap-2 group cursor-pointer active:scale-95 transition-transform"
      >
        <div className="relative">
          <Activity size={14} className={`${isSyncing ? 'text-indigo-400 animate-spin' : 'text-emerald-500 group-hover:text-indigo-400'}`} />
          {isSyncing && <Scan size={20} className="absolute -top-[3px] -left-[3px] text-indigo-500/50 animate-pulse" />}
        </div>
        <span className={`text-[9px] font-black tracking-widest uppercase transition-colors ${isSyncing ? 'text-indigo-400' : 'text-emerald-500/80 group-hover:text-indigo-400'}`}>
          {isSyncing ? 'Manual_Sync_Active' : 'Live_Node_Synced'}
        </span>
      </button>
    </div>
    
    <div className="text-right">
      <span className="block text-[8px] font-black text-slate-500 uppercase">Polling_Cycle</span>
      <span className="text-[10px] font-black text-indigo-400 uppercase tracking-tighter">10.0_MIN_INTERVAL</span>
    </div>
  </div>
</div>
      </DialogContent>
    </Dialog>
  );
}