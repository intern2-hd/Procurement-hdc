"use client";

import React, { useState, useMemo } from "react";
import { useRouter } from "next/navigation";
import { 
  Plus, RefreshCcw, Instagram, MessageCircle, Facebook, 
  Twitter, Clock, User as UserIcon, Calendar, Hash, FileText, X, Eye
} from "lucide-react";

interface SocialTicket {
  id: number;
  ticket_number: string | null;
  source_platform: string;
  customer_handle: string;
  subject: string;
  description?: string;
  status: string;
  priority: string;
  created_at: string;
  deadline_date?: string;
  created_by?: {
    name: string | null;
    email: string;
  };
  assigned_agent?: {
    id: number;
    name: string | null;
    email: string;
  };
}

interface Props {
  tickets: SocialTicket[];
  onRefresh: () => void;
}

const SocialTicketTable = ({ tickets, onRefresh }: Props) => {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState("Recieved");
  const [selectedDescription, setSelectedDescription] = useState<string | null>(null);

  const tabs = ["Recieved", "Accepted", "Completed"];

  const filteredTickets = useMemo(() => {
    // Exact match for the tabs provided
    return tickets.filter(t => t.status.trim() === activeTab);
  }, [tickets, activeTab]);

  const getPriorityColor = (priority: string) => {
    switch (priority.toLowerCase()) {
      case "urgent": return "text-red-600 bg-red-50 dark:bg-red-900/20 dark:text-red-400 border-red-200 dark:border-red-800";
      case "high": return "text-orange-600 bg-orange-50 dark:bg-orange-900/20 dark:text-orange-400 border-orange-200 dark:border-orange-800";
      default: return "text-blue-600 bg-blue-50 dark:bg-blue-900/20 dark:text-blue-400 border-blue-200 dark:border-blue-800";
    }
  };

  return (
    <div className="w-full space-y-6 bg-gray-50/50 dark:bg-gray-900 p-4 md:p-8 rounded-2xl border border-gray-200 dark:border-gray-800 shadow-sm transition-colors">
      
      {/* --- Header Area --- */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 px-1">
        <div>
          <h1 className="text-2xl font-extrabold text-gray-800 dark:text-white tracking-tight">Social Inbox</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400 font-medium">Manage and track assigned social queries</p>
        </div>
        <div className="flex gap-3">
          <button 
            onClick={onRefresh} 
            className="p-2.5 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 transition-all shadow-sm active:scale-90"
          >
            <RefreshCcw size={18} />
          </button>
          <button 
            onClick={() => router.push("/project-house/add-social-ticket")}
            className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white px-6 py-2.5 rounded-xl font-bold shadow-lg shadow-blue-500/30 transition-all active:scale-95"
          >
            <Plus size={18} /> Create Ticket
          </button>
        </div>
      </div>

      {/* --- Navigation Tabs --- */}
      <div className="flex items-center gap-1 border-b border-gray-200 dark:border-gray-800 overflow-x-auto no-scrollbar">
        {tabs.map((tab) => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            className={`px-8 py-3 text-sm font-bold transition-all relative whitespace-nowrap ${
              activeTab === tab 
              ? "text-blue-600 dark:text-blue-400" 
              : "text-gray-400 dark:text-gray-500 hover:text-gray-700 dark:hover:text-gray-300"
            }`}
          >
            {tab}
            {activeTab === tab && (
              <span className="absolute inset-x-0 bottom-0 h-0.5 bg-blue-600 dark:bg-blue-400" />
            )}
          </button>
        ))}
      </div>

      {/* --- Table Container --- */}
      <div className="bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-2xl overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[1200px]">
            <thead>
              <tr className="bg-gray-50/80 dark:bg-gray-900/50 text-gray-500 dark:text-gray-400 text-[11px] uppercase font-black tracking-widest border-b border-gray-200 dark:border-gray-800">
                <th className="px-6 py-4 w-24 text-center">ID</th>
                <th className="px-6 py-4">Subject</th>
                <th className="px-6 py-4">Description</th>
                <th className="px-6 py-4">Requester</th>
                <th className="px-6 py-4">Agent</th>
                <th className="px-6 py-4">Status</th>
                <th className="px-6 py-4">Priority</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
              {filteredTickets.length > 0 ? (
                filteredTickets.map((ticket) => (
                  <tr 
                    key={ticket.id} 
                    className="hover:bg-blue-50/30 dark:hover:bg-blue-900/10 transition-colors cursor-pointer group"
                  >
                    <td className="px-6 py-5 text-center font-black text-gray-400 dark:text-gray-600 text-xs">
                      #{ticket.id}
                    </td>

                    <td className="px-6 py-5">
                      <span className="text-sm font-bold text-gray-800 dark:text-white group-hover:text-blue-600 transition-colors">
                        {ticket.subject}
                      </span>
                    </td>

                    <td className="px-6 py-5">
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-gray-500 dark:text-gray-400 line-clamp-1 italic max-w-[200px]">
                          {ticket.description || "No details"}
                        </span>
                        {ticket.description && ticket.description.length > 30 && (
                          <button 
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedDescription(ticket.description || null);
                            }}
                            className="p-1 text-blue-500 hover:bg-blue-50 dark:hover:bg-blue-900/30 rounded transition-colors"
                          >
                            <Eye size={14} />
                          </button>
                        )}
                      </div>
                    </td>

                    <td className="px-6 py-5">
                      <div className="flex flex-col">
                        <span className="text-xs font-bold text-gray-700 dark:text-gray-300">
                          {ticket.created_by?.name || ticket.created_by?.email.split('@')[0] || "Self"}
                        </span>
                        <span className="text-[10px] text-gray-400">{ticket.created_by?.email}</span>
                      </div>
                    </td>

                    <td className="px-6 py-5">
                      <div className="flex flex-col">
                        <span className="text-xs font-bold text-gray-800 dark:text-gray-200">
                          {ticket.assigned_agent?.name || ticket.assigned_agent?.email.split('@')[0] || "Unassigned"}
                        </span>
                        <span className="text-[10px] text-gray-400">{ticket.assigned_agent?.email}</span>
                      </div>
                    </td>

                    <td className="px-6 py-5">
                      <div className="flex items-center gap-2">
                         <div className={`w-1.5 h-1.5 rounded-full ${ticket.status === 'Completed' ? 'bg-green-500' : 'bg-blue-500'}`} />
                         <span className="text-[11px] font-black uppercase text-gray-600 dark:text-gray-400">
                           {ticket.status}
                         </span>
                      </div>
                    </td>

                    <td className="px-6 py-5">
                       <span className={`px-3 py-1 rounded-lg text-[10px] font-black uppercase border ${getPriorityColor(ticket.priority)}`}>
                         {ticket.priority}
                       </span>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={7} className="py-24 text-center">
                    <div className="flex flex-col items-center gap-3 opacity-40">
                      <RefreshCcw size={40} className="text-gray-400 animate-spin-slow" />
                      <p className="text-xs font-black uppercase tracking-widest text-gray-500">
                        No tickets in {activeTab}
                      </p>
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* --- Description Dialog/Modal --- */}
      {selectedDescription && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white dark:bg-gray-900 w-full max-w-lg rounded-3xl p-8 shadow-2xl border border-gray-100 dark:border-gray-800 relative">
            <button 
              onClick={() => setSelectedDescription(null)}
              className="absolute top-6 right-6 p-2 text-gray-400 hover:text-gray-600 dark:hover:text-white transition-colors"
            >
              <X size={20} />
            </button>
            <div className="flex items-center gap-3 mb-6">
              <div className="p-3 bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 rounded-2xl">
                <FileText size={24} />
              </div>
              <h3 className="text-xl font-bold dark:text-white">Full Description</h3>
            </div>
            <div className="max-h-[60vh] overflow-y-auto pr-2 custom-scrollbar">
              <p className="text-gray-600 dark:text-gray-300 leading-relaxed whitespace-pre-wrap">
                {selectedDescription}
              </p>
            </div>
            <button 
              onClick={() => setSelectedDescription(null)}
              className="mt-8 w-full py-3 bg-gray-100 dark:bg-gray-800 text-gray-900 dark:text-white font-bold rounded-2xl hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default SocialTicketTable;