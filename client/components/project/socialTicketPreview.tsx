"use client";

import React, { useState, useMemo, useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import {
  Plus, RefreshCcw, Clock, User as UserIcon, Calendar,
  FileText, X, Eye, UserPlus, Search, Settings2, MessageSquare,
  Layers, AlertCircle, ChevronLeft, ChevronRight,
} from "lucide-react";
import { toast } from "sonner";
import {
  SocialTicketServices,
  type SocialTicketStatus,
} from "@/middleware/services/project-house/SocialTicketServices";
import { User } from "@/middleware/models/User";
import { formatDateGlobal } from "../ui/GlobalDateFormat";

// ─── Types ────────────────────────────────────────────────────────────────────

interface SocialTicket {
  id: number;
  ticket_number: string | null;
  source_platform: string;
  customer_handle: string;
  subject: string;
  description?: string;
  status: string;
  priority: string;
  ticket_type?: string;
  reference_ticket_id?: number | null;
  reference_ticket_number?: string | null;
  spawned_creative_ticket?: { id: number; ticket_number: string | null } | null;
  created_at: string;
  updated_at: string;
  deadline_date?: string;
  created_by?: { name: string | null; email: string };
  assigned_agent?: { id: number; name: string | null; email: string };
  latest_remark?: { text: string; user_name: string };
  sub_ticket_count?: number;
}

interface Pagination {
  page: number;
  per_page: number;
  total: number;
  total_pages: number;
  has_prev: boolean;
  has_next: boolean;
}

interface Props {
  allUsers: User[];
  onUsersRefresh: () => void;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const TABS: SocialTicketStatus[] = [
  "Raised",
  "Accepted",
  "Completed",
  "Closed",
  "Cancelled",
];

const PER_PAGE_OPTIONS = [
  { label: "25 / page", value: 25 },
  { label: "50 / page", value: 50 },
  { label: "100 / page", value: 100 },
  { label: "All", value: 0 },
];

// Stale time per tab query: 5 minutes — switching tabs and back won't re-fetch
const STALE_TIME = 1000 * 60 * 5;

// ─── Paginator Component ──────────────────────────────────────────────────────

function Paginator({
  pagination,
  onPage,
}: {
  pagination: Pagination;
  onPage: (p: number) => void;
}) {
  const { page, total_pages, has_prev, has_next } = pagination;

  // Build visible page numbers with ellipsis
  const pages = useMemo(() => {
    if (total_pages <= 7) {
      return Array.from({ length: total_pages }, (_, i) => i + 1);
    }
    const result: (number | "…")[] = [];
    result.push(1);
    if (page > 4) result.push("…");
    for (let p = Math.max(2, page - 2); p <= Math.min(total_pages - 1, page + 2); p++) {
      result.push(p);
    }
    if (page < total_pages - 3) result.push("…");
    result.push(total_pages);
    return result;
  }, [page, total_pages]);

  if (total_pages <= 1) return null;

  return (
    <div className="flex items-center justify-center gap-1 py-5">
      {/* Prev */}
      <button
        onClick={() => onPage(page - 1)}
        disabled={!has_prev}
        className="flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-bold border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-500 dark:text-gray-400 hover:bg-blue-50 dark:hover:bg-blue-900/20 hover:text-blue-600 disabled:opacity-40 disabled:pointer-events-none transition-all"
      >
        <ChevronLeft size={14} /> Prev
      </button>

      {/* Page numbers */}
      {pages.map((p, i) =>
        p === "…" ? (
          <span
            key={`ellipsis-${i}`}
            className="px-2 py-2 text-xs text-gray-400 select-none"
          >
            …
          </span>
        ) : (
          <button
            key={p}
            onClick={() => onPage(p as number)}
            className={`w-9 h-9 rounded-xl text-xs font-bold border transition-all ${p === page
                ? "bg-blue-600 text-white border-blue-600 shadow-lg shadow-blue-500/20"
                : "bg-white dark:bg-gray-900 text-gray-600 dark:text-gray-300 border-gray-200 dark:border-gray-700 hover:bg-blue-50 dark:hover:bg-blue-900/20 hover:text-blue-600 hover:border-blue-200"
              }`}
          >
            {p}
          </button>
        )
      )}

      {/* Next */}
      <button
        onClick={() => onPage(page + 1)}
        disabled={!has_next}
        className="flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-bold border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-500 dark:text-gray-400 hover:bg-blue-50 dark:hover:bg-blue-900/20 hover:text-blue-600 disabled:opacity-40 disabled:pointer-events-none transition-all"
      >
        Next <ChevronRight size={14} />
      </button>
    </div>
  );
}

// ─── Main Table Component ─────────────────────────────────────────────────────

const SocialTicketTable = ({ allUsers, onUsersRefresh }: Props) => {
  const router = useRouter();
  const queryClient = useQueryClient();

  // ── Tab & pagination state ─────────────────────────────────────────────────
  const [activeTab, setActiveTab] = useState<SocialTicketStatus>("Raised");
  const [perPage, setPerPage] = useState(25);
  // Per-tab page memory: so switching tabs restores the last page visited
  const [tabPages, setTabPages] = useState<Record<SocialTicketStatus, number>>({
    Raised: 1,
    Accepted: 1,
    Completed: 1,
    Closed: 1,
    Cancelled: 1,
  });
  const currentPage = tabPages[activeTab];

  const goToPage = (p: number) =>
    setTabPages((prev) => ({ ...prev, [activeTab]: p }));

  const handleTabChange = (tab: SocialTicketStatus) => {
    setActiveTab(tab);
    // Don't reset page — restore the last page the user was on for that tab
  };

  const handlePerPageChange = (val: number) => {
    setPerPage(val);
    // Reset all tabs to page 1 when changing density
    setTabPages({ Raised: 1, Accepted: 1, Completed: 1, Closed: 1, Cancelled: 1 });
  };

  // ── Search: raw input vs debounced value sent to API ──────────────────────
  const [searchInput, setSearchInput] = useState("");   // bound to <input>
  const [search, setSearch] = useState("");             // debounced → API
  const [selectedUser, setSelectedUser] = useState<string>("all");
  const [selectedTicketType, setSelectedTicketType] = useState<string>("ALL");
  const [showRemarksCol, setShowRemarksCol] = useState(false);
  const [showSettings, setShowSettings] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(searchInput);
      goToPage(1); // reset to first page on new search
    }, 400);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchInput]);

  // Reset page when owner filter changes
  const handleOwnerChange = (uid: string) => {
    setSelectedUser(uid);
    goToPage(1);
  };

  // Reset page when ticket type filter changes
  const handleTicketTypeChange = (type: string) => {
    setSelectedTicketType(type);
    goToPage(1);
  };

  // ── Per-tab data fetching ──────────────────────────────────────────────────
  const ownerId = selectedUser !== "all" ? Number(selectedUser) : undefined;
  const queryKey = ["social-tickets", activeTab, currentPage, perPage, search, ownerId, selectedTicketType];

  const { data: ticketsRes, isLoading, isFetching, refetch } = useQuery({
    queryKey,
    queryFn: () =>
      SocialTicketServices.getSocialTicketsByStatus(
        activeTab, currentPage, perPage, search, ownerId, selectedTicketType
      ),
    staleTime: STALE_TIME,
    placeholderData: (prev: any) => prev,
  });

  const tickets: SocialTicket[] =
    ticketsRes?.data?.tickets ?? ticketsRes?.tickets ?? [];
  const pagination: Pagination | null =
    ticketsRes?.data?.pagination ?? ticketsRes?.pagination ?? null;

  // ── Per-status users query ─────────────────────────────────────────────────
  // Fetches only the agents/requesters relevant to the active tab — no noise.
  const { data: statusUsersData } = useQuery({
    queryKey: ["social-ticket-users", activeTab],
    queryFn: () => SocialTicketServices.getStatusUsers(activeTab),
    staleTime: STALE_TIME,
  });
  const statusUsers: Array<{ id: number; name: string; email: string }> =
    statusUsersData?.data ?? statusUsersData ?? [];

  // ── Inline edit state ──────────────────────────────────────────────────────
  const [updatingId, setUpdatingId] = useState<number | null>(null);
  const [editType, setEditType] = useState<"status" | "deadline" | "owner" | "type" | null>(null);
  const [userSearch, setUserSearch] = useState("");
  const [selectedDescription, setSelectedDescription] = useState<string | null>(null);

  // ── Derived data ───────────────────────────────────────────────────────────
  // Search + owner filtering is now server-side; tickets from API are the source of truth.
  const filteredTickets = tickets;

  // Category counts from API response
  const typeCounts = ticketsRes?.data?.type_counts ?? ticketsRes?.type_counts ?? {
    ALL: pagination?.total ?? 0,
    Content: 0,
    Creatives: 0,
    "Content + Creative": 0,
  };

  // Owner dropdown: search within the status-scoped users
  const filteredUsers = useMemo(
    () =>
      statusUsers.filter(
        (u) =>
          u.name?.toLowerCase().includes(userSearch.toLowerCase()) ||
          u.email.toLowerCase().includes(userSearch.toLowerCase())
      ),
    [statusUsers, userSearch]
  );

  // ── Helpers ────────────────────────────────────────────────────────────────
  const handleUpdate = async (id: number, payload: any) => {
    try {
      const res = await SocialTicketServices.updateSocialTicket(id, payload);
      toast.success(res?.message || res?.data?.message || "Updated successfully");
      setUpdatingId(null);
      setEditType(null);
      setUserSearch("");
      // Invalidate all ticket queries so fresh data is loaded
      queryClient.invalidateQueries({ queryKey: ["social-tickets"] });
    } catch (err: any) {
      toast.error(`❌ ${err?.body?.data?.message || "Failed to update ticket"}`);
    }
  };

  const handleRefresh = () => {
    queryClient.invalidateQueries({ queryKey: ["social-tickets", activeTab] });
    refetch();
    onUsersRefresh();
  };

  const getPriorityColor = (priority: string) => {
    switch (priority?.toLowerCase()) {
      case "urgent":
        return "text-red-600 bg-red-200 dark:bg-red-900/40 dark:text-red-400 border-red-300 dark:border-red-500 animate-pulse shadow-[0_0_10px_rgba(220,38,38,0.2)]";
      case "high":
        return "text-orange-600 bg-orange-50 dark:bg-orange-900/20 dark:text-orange-400 border-orange-200 dark:border-orange-800";
      default:
        return "text-blue-600 bg-blue-50 dark:bg-blue-900/20 dark:text-blue-400 border-blue-200 dark:border-blue-800";
    }
  };

  const getTicketTypeBadge = (type?: string) => {
    switch (type) {
      case "Creatives":
        return (
          <span className="px-2.5 py-1 rounded-full text-[10px] font-extrabold tracking-wide uppercase bg-purple-100 dark:bg-purple-900/40 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800">
            Creatives
          </span>
        );
      case "Content + Creative":
        return (
          <span className="px-2.5 py-1 rounded-full text-[10px] font-extrabold tracking-wide uppercase bg-gradient-to-r from-purple-100 to-indigo-100 dark:from-purple-900/40 dark:to-indigo-900/40 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 shadow-sm">
            Content + Creative
          </span>
        );
      default:
        return (
          <span className="px-2.5 py-1 rounded-full text-[10px] font-extrabold tracking-wide uppercase bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
            Content
          </span>
        );
    }
  };

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <div className="w-full space-y-6 bg-white dark:bg-gray-900 p-4 md:p-8 rounded-2xl border border-gray-200 dark:border-gray-800 shadow-sm transition-colors">

      {/* ── Header ── */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 px-1">
        <div>
          <h1 className="text-2xl font-extrabold text-gray-800 dark:text-white tracking-tight">
            Content Inbox
          </h1>
          <p className="text-sm text-gray-500 dark:text-gray-400 font-medium">
            Manage and track assigned content queries
          </p>
        </div>

        <div className="flex flex-col items-end gap-3 relative">
          {/* Top row: settings, refresh, create */}
          <div className="flex items-center gap-3">
            {/* Column settings */}
            <button
              onClick={() => setShowSettings(!showSettings)}
              className={`p-2.5 rounded-xl border transition-all ${showSettings
                  ? "bg-blue-50 border-blue-200 text-blue-600"
                  : "bg-white dark:bg-gray-800 border-gray-200 dark:border-gray-700 text-gray-600"
                }`}
            >
              <Settings2 size={18} />
            </button>

            {showSettings && (
              <div className="absolute top-12 right-0 w-48 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-2xl shadow-xl z-[50] p-4 animate-in fade-in slide-in-from-top-2">
                <p className="text-[10px] font-black uppercase text-gray-400 mb-3 tracking-widest">
                  Display Columns
                </p>
                <label className="flex items-center gap-3 cursor-pointer group">
                  <input
                    type="checkbox"
                    checked={showRemarksCol}
                    onChange={() => setShowRemarksCol(!showRemarksCol)}
                    className="w-4 h-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                  />
                  <span className="text-xs font-bold text-gray-700 dark:text-gray-200 group-hover:text-blue-500">
                    Latest Remarks
                  </span>
                </label>
              </div>
            )}

            <button
              onClick={handleRefresh}
              className="p-2.5 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:bg-gray-100 transition-all shadow-sm"
            >
              <RefreshCcw size={18} className={isFetching ? "animate-spin" : ""} />
            </button>

            <button
              onClick={() => router.push("/project-house/add-social-ticket")}
              className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white px-6 py-2.5 rounded-xl font-bold shadow-lg shadow-blue-500/30 transition-all active:scale-95"
            >
              <Plus size={18} /> Create Ticket
            </button>
          </div>

          {/* Per-page selector — dropdown below the Create Ticket button */}
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-bold text-gray-400 uppercase tracking-widest">
              Show:
            </span>
            <select
              value={perPage}
              onChange={(e) => handlePerPageChange(Number(e.target.value))}
              className="px-3 py-1.5 text-[12px] font-bold border border-gray-200 dark:border-gray-700 rounded-xl bg-white dark:bg-gray-900 text-gray-600 dark:text-gray-300 outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer transition-all"
            >
              {PER_PAGE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* ── Tabs ── */}
      <div className="flex items-center gap-1 border-b border-gray-200 dark:border-gray-800 overflow-x-auto no-scrollbar">
        {TABS.map((tab) => (
          <button
            key={tab}
            onClick={() => handleTabChange(tab)}
            className={`px-8 py-3 text-sm font-bold transition-all relative whitespace-nowrap ${activeTab === tab
                ? "text-blue-600 dark:text-blue-400 border-b-2 border-blue-600 dark:border-blue-400"
                : "text-gray-400 dark:text-gray-500 hover:text-gray-700"
              }`}
          >
            {tab}
          </button>
        ))}
      </div>

      {/* ── Ticket Type Quick Filter Pills ── */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-1">
        <span className="text-xs font-bold text-gray-400 uppercase tracking-wider mr-1 hidden sm:inline">
          Filter Type:
        </span>
        {[
          { key: "ALL", label: "All Types", count: typeCounts.ALL ?? pagination?.total ?? 0 },
          { key: "Content", label: "Content", count: typeCounts.Content ?? 0 },
          { key: "Creatives", label: "Creatives", count: typeCounts.Creatives ?? 0 },
          { key: "Content + Creative", label: "Content + Creative", count: typeCounts["Content + Creative"] ?? 0 },
        ].map((pill) => {
          const isActive = selectedTicketType === pill.key;
          return (
            <button
              key={pill.key}
              onClick={() => handleTicketTypeChange(pill.key)}
              className={`flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-extrabold transition-all border ${
                isActive
                  ? pill.key === "Creatives"
                    ? "bg-purple-600 text-white border-purple-600 shadow-md shadow-purple-500/20"
                    : pill.key === "Content + Creative"
                    ? "bg-gradient-to-r from-purple-600 to-indigo-600 text-white border-indigo-600 shadow-md shadow-indigo-500/20"
                    : "bg-blue-600 text-white border-blue-600 shadow-md shadow-blue-500/20"
                  : "bg-gray-50 dark:bg-gray-800 text-gray-600 dark:text-gray-300 border-gray-200 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-700"
              }`}
            >
              <span>{pill.label}</span>
              <span
                className={`px-1.5 py-0.5 rounded-full text-[10px] ${
                  isActive
                    ? "bg-white/20 text-white"
                    : "bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-300"
                }`}
              >
                {pill.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* ── Search + Filters ── */}
      <div className="flex flex-col lg:flex-row gap-4 items-stretch lg:items-center justify-between">
        {/* Global search — server-side via debounce */}
        <div className="relative w-full lg:max-w-md">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
          <input
            type="text"
            placeholder="Search by SOC Number, Subject..."
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            className="w-full pl-11 pr-4 py-3 rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-sm dark:text-white outline-none focus:ring-2 focus:ring-blue-500 transition-all"
          />
          {searchInput && (
            <button
              onClick={() => setSearchInput("")}
              className="absolute right-4 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
            >
              <X size={14} />
            </button>
          )}
        </div>

        {/* Owner & Type Filters */}
        <div className="flex flex-wrap items-center gap-3">
          {/* Ticket Type filter */}
          <select
            value={selectedTicketType}
            onChange={(e) => handleTicketTypeChange(e.target.value)}
            className="px-4 py-3 rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-sm dark:text-white outline-none focus:ring-2 focus:ring-blue-500 min-w-[170px]"
          >
            <option value="ALL">All Ticket Types</option>
            <option value="Content">Content</option>
            <option value="Creatives">Creatives</option>
            <option value="Content + Creative">Content + Creative</option>
          </select>

          {/* Owner filter — only users relevant to this status tab */}
          <select
            value={selectedUser}
            onChange={(e) => handleOwnerChange(e.target.value)}
            className="px-4 py-3 rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-sm dark:text-white outline-none focus:ring-2 focus:ring-blue-500 min-w-[180px]"
          >
            <option value="all">All Owners / Requesters</option>
            {statusUsers.map((user) => (
              <option key={user.id} value={user.id}>
                {user.name || user.email}
              </option>
            ))}
          </select>

          {(searchInput || selectedUser !== "all" || selectedTicketType !== "ALL") && (
            <button
              onClick={() => { setSearchInput(""); setSelectedUser("all"); setSelectedTicketType("ALL"); }}
              className="px-4 py-3 rounded-2xl bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400 text-sm font-bold hover:opacity-80 transition-all"
            >
              Clear
            </button>
          )}
        </div>
      </div>

      {/* ── Table ── */}
      <div className="bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-2xl overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[1400px]">
            <thead>
              <tr className="bg-gray-50/80 dark:bg-gray-900/50 text-gray-500 dark:text-gray-400 text-[11px] uppercase font-black tracking-widest border-b border-gray-200 dark:border-gray-800">
                <th className="px-6 py-4 w-20 text-center font-bold">ID</th>
                <th className="px-6 py-4 font-bold">Type</th>
                <th className="px-6 py-4 font-bold">Subject</th>
                <th className="px-6 py-4 font-bold text-center">Sub-Tasks</th>
                <th className="px-6 py-4 font-bold">Requester</th>
                <th className="px-6 py-4 font-bold">Owner</th>
                <th className="px-6 py-4 font-bold">Timeline</th>
                <th className="px-6 py-4 font-bold">Last Updated</th>
                <th className="px-6 py-4 font-bold">Status</th>
                {showRemarksCol && <th className="px-6 py-4 font-bold">Latest Remark</th>}
                <th className="px-6 py-4 text-center font-bold">Priority</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-gray-100 dark:divide-gray-800 text-gray-900 dark:text-gray-100">
              {isLoading ? (
                // Skeleton rows
                Array.from({ length: perPage || 5 }).map((_, i) => (
                  <tr key={i} className="animate-pulse">
                    {Array.from({ length: showRemarksCol ? 11 : 10 }).map((__, j) => (
                      <td key={j} className="px-6 py-5">
                        <div className="h-4 bg-gray-100 dark:bg-gray-800 rounded-lg" />
                      </td>
                    ))}
                  </tr>
                ))
              ) : filteredTickets.length === 0 ? (
                <tr>
                  <td colSpan={showRemarksCol ? 11 : 10} className="py-20 text-center">
                    <div className="flex flex-col items-center gap-4 opacity-40">
                      <div className="p-6 bg-gray-100 dark:bg-gray-800 rounded-[2rem]">
                        <MessageSquare size={48} className="text-gray-400" />
                      </div>
                      <p className="text-xs font-black uppercase tracking-[0.3em] text-gray-500">
                        No {activeTab} Tickets Found
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                filteredTickets.map((ticket) => (
                  <tr
                    key={ticket.id}
                    onClick={() => router.push(`/project-house/Social-Ticket/${ticket.id}`)}
                    className="hover:bg-blue-50/30 dark:hover:bg-blue-900/10 transition-colors group cursor-pointer"
                  >
                    {/* ID */}
                    <td className="px-6 py-5 text-center font-black text-gray-400 dark:text-gray-600 text-xs">
                      #{ticket.id}
                    </td>

                    {/* Type */}
                    <td className="px-6 py-5 whitespace-nowrap">
                      <div
                        onClick={(e) => {
                          e.stopPropagation();
                          setUpdatingId(ticket.id);
                          setEditType("type");
                        }}
                        className="cursor-pointer hover:opacity-80 hover:scale-105 transition-all inline-block"
                        title="Click to change ticket type"
                      >
                        {getTicketTypeBadge(ticket.ticket_type)}
                      </div>
                    </td>

                    {/* Subject */}
                    <td className="px-6 py-5">
                      <div className="flex flex-col gap-1.5">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-bold group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                            {ticket.subject}
                          </span>
                          {/* Reference Ticket Link (if this ticket was spawned) */}
                          {ticket.reference_ticket_id && (
                            <span
                              onClick={(e) => {
                                e.stopPropagation();
                                router.push(`/project-house/Social-Ticket/${ticket.reference_ticket_id}`);
                              }}
                              className="inline-flex items-center gap-1 text-[10px] font-bold text-purple-600 hover:text-purple-700 hover:underline bg-purple-50 dark:bg-purple-950/40 px-2 py-0.5 rounded-full border border-purple-200 dark:border-purple-800/50 cursor-pointer"
                              title="View original reference ticket"
                            >
                              Ref: {ticket.reference_ticket_number || `#SOC-${ticket.reference_ticket_id}`}
                            </span>
                          )}
                          {/* Spawned Creative Ticket Link (two-way link) */}
                          {ticket.spawned_creative_ticket && (
                            <span
                              onClick={(e) => {
                                e.stopPropagation();
                                if (ticket.spawned_creative_ticket?.id) {
                                  router.push(`/project-house/Social-Ticket/${ticket.spawned_creative_ticket.id}`);
                                }
                              }}
                              className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-600 dark:text-emerald-400 hover:underline bg-emerald-50 dark:bg-emerald-950/40 px-2 py-0.5 rounded-full border border-emerald-200 dark:border-emerald-800/50 cursor-pointer shadow-sm"
                              title="View spawned Creative ticket"
                            >
                              🎨 Creative: {ticket.spawned_creative_ticket.ticket_number || `#SOC-${ticket.spawned_creative_ticket.id}`}
                            </span>
                          )}
                          {/* Ready to Close -> Auto Handoff Pill */}
                          {ticket.ticket_type === "Content + Creative" && ticket.status === "Completed" && !ticket.spawned_creative_ticket && (
                            <span
                              onClick={(e) => {
                                e.stopPropagation();
                                setUpdatingId(ticket.id);
                                setEditType("status");
                              }}
                              className="inline-flex items-center gap-1 text-[10px] font-black text-amber-700 dark:text-amber-300 bg-amber-100 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-700 px-2 py-0.5 rounded-full animate-pulse shadow-sm cursor-pointer hover:bg-amber-200"
                              title="Click to change status to Closed and auto-assign to Sanket"
                            >
                              ⚡ Ready to Close → Will Auto-Assign to Sanket
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                          <span className="text-[11px] text-gray-400 line-clamp-1 italic max-w-[150px]">
                            {ticket.description || "No details"}
                          </span>
                          {ticket.description && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedDescription(ticket.description || null);
                              }}
                              className="p-0.5 text-blue-500 hover:scale-110 transition-transform"
                            >
                              <Eye size={12} />
                            </button>
                          )}
                        </div>
                      </div>
                    </td>

                    {/* Sub-tasks */}
                    <td className="px-6 py-5 text-center">
                      {(ticket.sub_ticket_count ?? 0) > 0 ? (
                        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 border border-blue-100 dark:border-blue-800">
                          <Layers size={12} />
                          <span className="text-[11px] font-black">{ticket.sub_ticket_count}</span>
                        </div>
                      ) : (
                        <span className="text-[10px] text-gray-300 font-bold uppercase tracking-tighter">
                          0
                        </span>
                      )}
                    </td>

                    {/* Requester */}
                    <td className="px-6 py-5">
                      <div className="flex flex-col">
                        <span className="text-xs font-bold">{ticket.created_by?.name || "Self"}</span>
                        <span className="text-[10px] text-gray-500">{ticket.created_by?.email}</span>
                      </div>
                    </td>

                    {/* Owner */}
                    <td className="px-6 py-5">
                      <div
                        onClick={(e) => {
                          e.stopPropagation();
                          setUpdatingId(ticket.id);
                          setEditType("owner");
                        }}
                        className="flex items-center gap-2 cursor-pointer hover:bg-gray-100 dark:hover:bg-gray-800 p-1.5 rounded-xl transition-all group/owner w-fit"
                      >
                        <div className="w-8 h-8 rounded-full bg-blue-50 dark:bg-blue-900/30 flex items-center justify-center text-blue-600 dark:text-blue-400 border border-blue-100 dark:border-blue-800">
                          {ticket.assigned_agent ? (
                            <UserIcon size={14} />
                          ) : (
                            <UserPlus size={14} className="animate-pulse" />
                          )}
                        </div>
                        <div className="flex flex-col">
                          <span className={`text-xs font-bold ${ticket.assigned_agent ? "" : "text-blue-600 dark:text-blue-400 italic"}`}>
                            {ticket.assigned_agent?.name ||
                              ticket.assigned_agent?.email.split("@")[0] ||
                              "Assign Owner"}
                          </span>
                          {ticket.assigned_agent && (
                            <span className="text-[10px] text-gray-500">
                              {ticket.assigned_agent.email}
                            </span>
                          )}
                        </div>
                      </div>
                    </td>

                    {/* Timeline */}
                    <td className="px-6 py-5">
                      <div className="space-y-1.5" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center gap-1.5 text-[10px] text-gray-500">
                          <Clock size={10} />
                          <span>Created: {formatDateGlobal(ticket.created_at)}</span>
                        </div>
                        {(() => {
                          if (!ticket.deadline_date) {
                            return (
                              <div
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setUpdatingId(ticket.id);
                                  setEditType("deadline");
                                }}
                                className="flex items-center gap-1.5 text-xs font-bold text-orange-600 cursor-pointer hover:underline"
                              >
                                <Calendar size={12} />
                                <span>Set Date</span>
                              </div>
                            );
                          }
                          const now = new Date();
                          const todayNum = parseInt(
                            `${now.getFullYear()}${(now.getMonth() + 1).toString().padStart(2, "0")}${now.getDate().toString().padStart(2, "0")}`
                          );
                          const [year, month, day] = ticket.deadline_date.split("-").map(Number);
                          const deadlineNum = parseInt(
                            `${year}${month.toString().padStart(2, "0")}${day.toString().padStart(2, "0")}`
                          );
                          const isLate =
                            todayNum > deadlineNum &&
                            !["Completed", "Cancelled"].includes(ticket.status);
                          return (
                            <div
                              onClick={(e) => {
                                e.stopPropagation();
                                setUpdatingId(ticket.id);
                                setEditType("deadline");
                              }}
                              className={`flex items-center gap-1.5 text-xs font-bold cursor-pointer hover:underline transition-colors ${isLate
                                  ? "text-red-600 dark:text-red-400 animate-pulse font-black"
                                  : "text-gray-600 dark:text-gray-400"
                                }`}
                            >
                              <Calendar size={12} />
                              <span>Due: {formatDateGlobal(ticket.deadline_date)}</span>
                              {isLate && <AlertCircle size={10} className="ml-1" />}
                            </div>
                          );
                        })()}
                      </div>
                    </td>

                    {/* Last updated */}
                    <td className="px-6 py-5">
                      <div className="flex flex-col gap-1">
                        <div className="flex items-center gap-1.5 text-[11px] text-gray-500 dark:text-gray-400">
                          <RefreshCcw size={11} />
                          <span className="font-semibold">
                            {ticket.updated_at ? formatDateGlobal(ticket.updated_at) : "Not Updated"}
                          </span>
                        </div>
                        <span className="text-[10px] uppercase tracking-wide text-blue-500 font-bold">
                          Latest Activity
                        </span>
                      </div>
                    </td>

                    {/* Status */}
                    <td className="px-6 py-5">
                      <div
                        onClick={(e) => {
                          e.stopPropagation();
                          setUpdatingId(ticket.id);
                          setEditType("status");
                        }}
                        className="flex items-center gap-2 cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-800 p-1 rounded-md transition-all w-fit"
                      >
                        <div
                          className={`w-2 h-2 rounded-full ${ticket.status === "Completed" ? "bg-green-500" : "bg-blue-500"
                            }`}
                        />
                        <span className="text-[11px] font-black uppercase text-gray-600 dark:text-gray-400 underline decoration-dotted">
                          {ticket.status}
                        </span>
                      </div>
                    </td>

                    {/* Latest Remark (optional column) */}
                    {showRemarksCol && (
                      <td className="px-6 py-5">
                        {ticket.latest_remark ? (
                          <div className="flex flex-col max-w-[200px] gap-1 bg-gray-50 dark:bg-gray-800/50 p-2 rounded-lg border border-gray-100 dark:border-gray-700">
                            <div className="flex items-center gap-1 text-[9px] font-black text-blue-500 uppercase tracking-tighter">
                              <MessageSquare size={10} /> {ticket.latest_remark.user_name}
                            </div>
                            <p className="text-[11px] text-gray-500 dark:text-gray-400 line-clamp-1 italic">
                              "{ticket.latest_remark.text}"
                            </p>
                          </div>
                        ) : (
                          <span className="text-[10px] text-gray-300 uppercase font-bold tracking-widest">
                            No Remarks
                          </span>
                        )}
                      </td>
                    )}

                    {/* Priority */}
                    <td className="px-6 py-5 text-center">
                      <span className={`px-3 py-1 rounded-lg text-[10px] font-black uppercase border ${getPriorityColor(ticket.priority)}`}>
                        {ticket.priority}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* ── Pagination bar ── */}
        {pagination && (
          <div className="border-t border-gray-100 dark:border-gray-800 px-6">
            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 py-3">
              <p className="text-[11px] text-gray-400 font-medium">
                Showing{" "}
                <span className="font-black text-gray-600 dark:text-gray-300">
                  {perPage === 0
                    ? pagination.total
                    : Math.min((currentPage - 1) * perPage + filteredTickets.length, pagination.total)}
                </span>{" "}
                of{" "}
                <span className="font-black text-gray-600 dark:text-gray-300">
                  {pagination.total}
                </span>{" "}
                tickets
              </p>
              <Paginator pagination={pagination} onPage={goToPage} />
            </div>
          </div>
        )}
      </div>

      {/* ── Inline edit modal ── */}
      {updatingId && (
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
          onClick={() => { setUpdatingId(null); setEditType(null); }}
        >
          <div
            className="bg-white dark:bg-gray-900 w-full max-w-sm rounded-3xl p-6 shadow-2xl border dark:border-gray-800 transition-all scale-in-center"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-lg font-black dark:text-white capitalize">Update {editType}</h3>
              <button
                onClick={() => { setUpdatingId(null); setEditType(null); setUserSearch(""); }}
                className="p-1 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-full"
              >
                <X size={18} className="text-gray-400" />
              </button>
            </div>

            {editType === "status" && (
              <div className="grid grid-cols-1 gap-2">
                {TABS.map((s) => (
                  <button
                    key={s}
                    onClick={() => handleUpdate(updatingId, { status: s })}
                    className="w-full text-left px-5 py-3 rounded-2xl hover:bg-blue-50 dark:hover:bg-blue-900/20 text-sm font-bold dark:text-gray-200 border border-transparent hover:border-blue-100 dark:hover:border-blue-800 transition-all"
                  >
                    {s}
                  </button>
                ))}
              </div>
            )}

            {editType === "type" && (
              <div className="grid grid-cols-1 gap-2.5">
                {[
                  { value: "Content", label: "Content", desc: "General content requests & copywriting" },
                  { value: "Creatives", label: "Creatives", desc: "Design, graphics & visual assets" },
                  { value: "Content + Creative", label: "Content + Creative", desc: "Content followed by Creative task upon closing" },
                ].map((item) => (
                  <button
                    key={item.value}
                    onClick={() => handleUpdate(updatingId, { ticket_type: item.value })}
                    className="w-full text-left p-3.5 rounded-2xl hover:bg-purple-50 dark:hover:bg-purple-900/20 border border-gray-100 dark:border-gray-800 hover:border-purple-200 dark:hover:border-purple-800 transition-all flex flex-col gap-1"
                  >
                    <span className="text-sm font-bold text-gray-800 dark:text-gray-200">
                      {item.label}
                    </span>
                    <span className="text-[11px] text-gray-400">
                      {item.desc}
                    </span>
                  </button>
                ))}
              </div>
            )}

            {editType === "deadline" && (
              <input
                type="date"
                className="w-full p-4 bg-gray-50 dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 dark:text-white focus:ring-2 focus:ring-blue-500 outline-none transition-all font-medium"
                onChange={(e) => handleUpdate(updatingId, { deadline_date: e.target.value })}
              />
            )}

            {editType === "owner" && (
              <div className="space-y-4">
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
                  <input
                    type="text"
                    placeholder="Search agents..."
                    className="w-full pl-10 pr-4 py-3 bg-gray-50 dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 dark:text-white outline-none text-sm"
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                  />
                </div>
                <div className="max-h-60 overflow-y-auto space-y-1 custom-scrollbar pr-1">
                  {filteredUsers.map((user) => (
                    <button
                      key={user.id}
                      onClick={() => handleUpdate(updatingId, { assigned_agent_id: user.id })}
                      className="w-full text-left px-4 py-3 rounded-xl hover:bg-blue-50 dark:hover:bg-blue-900/20 transition-all"
                    >
                      <p className="text-[13px] text-gray-500">{user.email}</p>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <button
              onClick={() => { setUpdatingId(null); setEditType(null); }}
              className="mt-6 w-full py-3 bg-gray-50 dark:bg-gray-800 text-gray-500 dark:text-gray-400 font-bold rounded-2xl hover:bg-gray-100 transition-colors text-xs uppercase"
            >
              Close
            </button>
          </div>
        </div>
      )}

      {/* ── Description modal ── */}
      {selectedDescription && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in"
          onClick={() => setSelectedDescription(null)}
        >
          <div
            className="bg-white dark:bg-gray-900 w-full max-w-lg rounded-3xl p-8 shadow-2xl border border-gray-100 dark:border-gray-800 relative"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              onClick={() => setSelectedDescription(null)}
              className="absolute top-6 right-6 p-2 text-gray-400 hover:text-white transition-colors"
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
              className="mt-8 w-full py-3 bg-gray-100 dark:bg-gray-800 text-gray-900 dark:text-white font-bold rounded-2xl hover:bg-gray-200 transition-colors text-xs uppercase"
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