"use client";

import { useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useState, useMemo } from "react";
import { Plus, RefreshCcw, Search, Clock, Calendar, ShieldCheck, User as UserIcon } from "lucide-react";
import { NpdTicketServices } from "@/middleware/services/project-house/NpdTicketServices";
import { formatDateGlobal } from "@/components/ui/GlobalDateFormat";

const NpdTicketsSkeleton = () => (
  <div className="container mx-auto py-8 px-4">
    <div className="flex justify-between items-center mb-8 animate-pulse">
      <div className="h-10 bg-gray-200 dark:bg-gray-800 rounded w-48"></div>
      <div className="h-10 bg-gray-200 dark:bg-gray-800 rounded w-32"></div>
    </div>
    <div className="animate-pulse space-y-4">
      {[1, 2, 3, 4].map((i) => (
        <div key={i} className="h-20 bg-gray-100 dark:bg-gray-850 rounded-2xl w-full"></div>
      ))}
    </div>
  </div>
);

export default function NpdTicketsPage() {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState("Pending Approval");
  const [searchQuery, setSearchQuery] = useState("");

  const {
    data: npdTicketsRes,
    isLoading,
    refetch,
  } = useQuery({
    queryKey: ["npd-tickets"],
    queryFn: () => NpdTicketServices.getAllNpdTickets(),
    staleTime: 1000 * 60 * 2, // 2 minutes cache
  });

  const tickets = npdTicketsRes?.data || npdTicketsRes || [];
  const tabs = ["Pending Approval", "Raised", "In-Progress", "Completed", "Rejected"];

  const filteredTickets = useMemo(() => {
    return tickets.filter((t: any) => {
      const matchesStatus = t.status === activeTab;
      const matchesSearch =
        !searchQuery ||
        t.project_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        String(t.id).includes(searchQuery) ||
        (t.owner_email && t.owner_email.toLowerCase().includes(searchQuery.toLowerCase()));
      return matchesStatus && matchesSearch;
    });
  }, [tickets, activeTab, searchQuery]);

  if (isLoading) return <NpdTicketsSkeleton />;

  const getStatusBadgeClass = (status: string) => {
    switch (status) {
      case "Pending Approval":
        return "bg-amber-100 dark:bg-amber-950/40 text-amber-800 dark:text-amber-400 border-amber-200 dark:border-amber-900";
      case "Raised":
        return "bg-blue-100 dark:bg-blue-950/40 text-blue-800 dark:text-blue-400 border-blue-200 dark:border-blue-900";
      case "In-Progress":
        return "bg-purple-100 dark:bg-purple-950/40 text-purple-800 dark:text-purple-400 border-purple-200 dark:border-purple-900";
      case "Completed":
        return "bg-emerald-100 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-400 border-emerald-200 dark:border-emerald-900";
      case "Rejected":
        return "bg-rose-100 dark:bg-rose-950/40 text-rose-800 dark:text-rose-400 border-rose-200 dark:border-rose-900";
      default:
        return "bg-gray-100 dark:bg-gray-800 text-gray-800 dark:text-gray-400 border-gray-200 dark:border-gray-750";
    }
  };

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-black transition-colors duration-300">
      <div className="max-w-[1600px] mx-auto p-4 md:p-8 lg:p-10 space-y-6">
        {/* Header Block */}
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 bg-white dark:bg-gray-900 p-6 rounded-2xl border border-gray-200 dark:border-gray-800 shadow-sm transition-colors">
          <div>
            <h1 className="text-2xl font-extrabold text-gray-800 dark:text-white tracking-tight">NPD Tickets</h1>
            <p className="text-sm text-gray-500 dark:text-gray-400 font-medium">
              New Product Development ticket lifecycle & approval workflow
            </p>
          </div>
          <div className="flex gap-3">
            <button
              onClick={() => refetch()}
              className="p-2.5 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 transition-all"
              title="Refresh"
            >
              <RefreshCcw size={18} />
            </button>
            <button
              onClick={() => router.push("/project-house/add-npd-ticket")}
              className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white px-6 py-2.5 rounded-xl font-bold shadow-lg shadow-blue-500/30 transition-all active:scale-95"
            >
              <Plus size={18} /> Create NPD Ticket
            </button>
          </div>
        </div>

        {/* Filters and Tabs Grid */}
        <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 p-6 rounded-2xl shadow-sm transition-colors space-y-6">
          {/* Navigation Tabs */}
          <div className="flex items-center gap-1 border-b border-gray-200 dark:border-gray-800 overflow-x-auto no-scrollbar">
            {tabs.map((tab) => (
              <button
                key={tab}
                onClick={() => setActiveTab(tab)}
                className={`px-6 py-3 text-sm font-bold transition-all relative whitespace-nowrap ${
                  activeTab === tab
                    ? "text-blue-600 dark:text-blue-400 border-b-2 border-blue-600 dark:border-blue-400"
                    : "text-gray-400 dark:text-gray-500 hover:text-gray-700 dark:hover:text-gray-300"
                }`}
              >
                {tab}
              </button>
            ))}
          </div>

          {/* Search bar */}
          <div className="relative w-full md:max-w-md">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
            <input
              type="text"
              placeholder="Search by project name, ID, or owner email..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-11 pr-4 py-3 rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-sm dark:text-white outline-none focus:ring-2 focus:ring-blue-500 transition-all"
            />
          </div>

          {/* Table */}
          <div className="bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-2xl overflow-hidden shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[1000px]">
                <thead>
                  <tr className="bg-gray-50/80 dark:bg-gray-900/50 text-gray-500 dark:text-gray-400 text-[11px] uppercase font-black tracking-widest border-b border-gray-200 dark:border-gray-800">
                    <th className="px-6 py-4 w-20 text-center font-bold">ID</th>
                    <th className="px-6 py-4 font-bold">Project Name</th>
                    <th className="px-6 py-4 font-bold">Owner</th>
                    <th className="px-6 py-4 font-bold">Timeline / Deadline</th>
                    <th className="px-6 py-4 font-bold">Approval Info</th>
                    <th className="px-6 py-4 font-bold">Status</th>
                    <th className="px-6 py-4 font-bold">Created At</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-gray-800 text-gray-900 dark:text-gray-100">
                  {filteredTickets.length > 0 ? (
                    filteredTickets.map((ticket: any) => (
                      <tr
                        key={ticket.id}
                        onClick={() => router.push(`/project-house/npd-tickets/${ticket.id}`)}
                        className="hover:bg-blue-50/30 dark:hover:bg-blue-900/10 transition-colors group cursor-pointer"
                      >
                        <td className="px-6 py-5 text-center font-black text-gray-400 dark:text-gray-600 text-xs">
                          #{ticket.id}
                        </td>
                        <td className="px-6 py-5 font-bold group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                          {ticket.project_name}
                        </td>
                        <td className="px-6 py-5">
                          <div className="flex items-center gap-2">
                            <div className="w-7 h-7 rounded-full bg-blue-50 dark:bg-blue-900/30 flex items-center justify-center text-blue-600 dark:text-blue-400 border border-blue-100 dark:border-blue-800">
                              <UserIcon size={12} />
                            </div>
                            <div className="flex flex-col">
                              <span className="text-xs font-bold">{ticket.owner_name || "Self"}</span>
                              <span className="text-[10px] text-gray-500">{ticket.owner_email}</span>
                            </div>
                          </div>
                        </td>
                        <td className="px-6 py-5">
                          <div className="space-y-1">
                            <div className="flex items-center gap-1.5 text-xs font-bold text-gray-700 dark:text-gray-300">
                              <Calendar size={12} />
                              <span>Due: {formatDateGlobal(ticket.deadline)}</span>
                            </div>
                            {ticket.revised_deadline && (
                              <div className="flex items-center gap-1.5 text-[11px] font-bold text-purple-600 dark:text-purple-400">
                                <Calendar size={12} />
                                <span>Revised: {formatDateGlobal(ticket.revised_deadline)}</span>
                              </div>
                            )}
                          </div>
                        </td>
                        <td className="px-6 py-5">
                          {ticket.approved_by ? (
                            <div className="flex items-center gap-1.5 text-xs text-emerald-600 dark:text-emerald-400 font-semibold">
                              <ShieldCheck size={14} />
                              <span>Approved ({ticket.approved_by_email?.split("@")[0]})</span>
                            </div>
                          ) : ticket.status === "Rejected" ? (
                            <span className="text-xs text-rose-500 font-semibold">Rejected</span>
                          ) : (
                            <span className="text-xs text-gray-400 italic">Awaiting Approval</span>
                          )}
                        </td>
                        <td className="px-6 py-5">
                          <span
                            className={`px-3 py-1 rounded-lg text-[10px] font-black uppercase border ${getStatusBadgeClass(
                              ticket.status
                            )}`}
                          >
                            {ticket.status}
                          </span>
                        </td>
                        <td className="px-6 py-5 text-xs text-gray-500 dark:text-gray-400">
                          <div className="flex items-center gap-1">
                            <Clock size={12} />
                            <span>{formatDateGlobal(ticket.created_at)}</span>
                          </div>
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={7} className="px-6 py-12 text-center text-gray-400 dark:text-gray-600">
                        <p className="text-sm font-bold uppercase tracking-wider">No tickets found</p>
                        <p className="text-xs mt-1">Try changing tabs or search query</p>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
