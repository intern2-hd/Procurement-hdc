"use client";

import React, { useState, useMemo } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { TicketServices } from "@/middleware/services/project-house/ticketServices";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Search,
  RefreshCcw,
  Ticket as TicketIcon,
  Package,
  CalendarDays,
  Inbox,
  Boxes,
  Activity,
  AlertTriangle,
  FilterX
} from "lucide-react";
import { cn } from "@/lib/utils";

// --- Date Formatter Utility ---
function formatDate(dateStr: string | null | undefined) {
  if (!dateStr) return "N/A";
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return "N/A";
  return d.toLocaleDateString("en-US", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

import useStore from "@/stores/authStore";

export default function PendingMfgTicketList() {
  const [search, setSearch] = useState("");
  const [selectedStatus, setSelectedStatus] = useState("all");
  const [selectedSku, setSelectedSku] = useState("all");
  const [selectedDeadline, setSelectedDeadline] = useState("all");
  const selectedLocation = useStore((state) => state.selectedLocation);

  // --- QUERY ---
  // We query all unallocated tickets and filter them entirely client-side
  // for an instantaneous, zero-lag searching and filtering experience.
  const { data, isLoading, isRefetching, refetch } = useQuery({
    queryKey: ["pending-mfg-tickets", selectedLocation],
    queryFn: () => TicketServices.GetUnallocatedProductionSkus(undefined, selectedLocation || undefined),
    staleTime: 1000 * 60,
  });

  const allItems = useMemo(() => {
    return Array.isArray(data) ? data : data?.data || [];
  }, [data]);

  // --- FILTER DROPDOWN DATA ---
  const uniqueSkus = useMemo(() => {
    const skus = new Set<string>();
    allItems.forEach((item: any) => {
      if (item.sku_code) skus.add(item.sku_code);
    });
    return Array.from(skus).sort();
  }, [allItems]);

  const uniqueStatuses = useMemo(() => {
    const statuses = new Set<string>();
    allItems.forEach((item: any) => {
      if (item.status) statuses.add(item.status);
    });
    return Array.from(statuses).sort();
  }, [allItems]);

  // --- CLIENT-SIDE FILTERING LOGIC ---
  const filteredItems = useMemo(() => {
    return allItems.filter((item: any) => {
      // 1. Search filter (Ticket ID, SKU, Product Name, or Project Name)
      const searchLower = search.toLowerCase().trim();
      const matchesSearch =
        !searchLower ||
        item.ticket_id?.toString().includes(searchLower) ||
        item.project_name?.toLowerCase().includes(searchLower) ||
        item.sku_code?.toLowerCase().includes(searchLower) ||
        item.product_name?.toLowerCase().includes(searchLower);

      // 2. Status filter
      const matchesStatus =
        !selectedStatus || selectedStatus === "all" || item.status === selectedStatus;

      // 3. SKU filter
      const matchesSku =
        !selectedSku || selectedSku === "all" || item.sku_code === selectedSku;

      // 4. Deadline filter
      let matchesDeadline = true;
      if (selectedDeadline && selectedDeadline !== "all") {
        const today = new Date();
        today.setHours(0, 0, 0, 0);

        const deadlineDate = item.deadline_date ? new Date(item.deadline_date) : null;
        const revisedDate = item.revised_deadline ? new Date(item.revised_deadline) : null;
        const activeDeadline = revisedDate || deadlineDate;

        if (!activeDeadline) {
          matchesDeadline = false;
        } else {
          activeDeadline.setHours(0, 0, 0, 0);
          if (selectedDeadline === "overdue") {
            matchesDeadline = activeDeadline < today;
          } else if (selectedDeadline === "today") {
            matchesDeadline = activeDeadline.getTime() === today.getTime();
          } else if (selectedDeadline === "upcoming") {
            matchesDeadline = activeDeadline > today;
          }
        }
      }

      return matchesSearch && matchesStatus && matchesSku && matchesDeadline;
    });
  }, [allItems, search, selectedStatus, selectedSku, selectedDeadline]);

  // --- STATISTICS CALCULATED ON FILTERED DATA ---
  const stats = useMemo(() => {
    const totalPendingSKUs = filteredItems.length;
    const uniqueTickets = new Set(filteredItems.map((item: any) => item.ticket_id));
    const totalPendingTickets = uniqueTickets.size;
    const totalUnits = filteredItems.reduce((acc: number, curr: any) => acc + (curr.qty || 0), 0);

    return {
      totalPendingTickets,
      totalPendingSKUs,
      totalUnits,
    };
  }, [filteredItems]);

  // --- STOCK LEVEL WARNING ---
  const getStockBadge = (stock: number, qty: number) => {
    const isSufficient = stock >= qty;
    return (
      <Badge className={cn(
        "rounded-xl px-2.5 py-1 text-xs font-bold transition-all shadow-sm select-none border",
        isSufficient 
          ? "bg-emerald-50/70 text-emerald-600 border-emerald-200/50 hover:bg-emerald-50 dark:bg-emerald-950/20 dark:text-emerald-400 dark:border-emerald-900/30" 
          : "bg-rose-50/70 text-rose-600 border-rose-200/50 hover:bg-rose-50 dark:bg-rose-950/20 dark:text-rose-400 dark:border-rose-900/30"
      )}>
        {!isSufficient && <AlertTriangle size={10} className="mr-1 text-rose-500 inline" />}
        {stock} Units
      </Badge>
    );
  };

  // --- TIMELINE DEADLINE BADGE ---
  const getDeadlineBadge = (dateStr: string | null | undefined, revisedStr: string | null | undefined) => {
    const activeDateStr = revisedStr || dateStr;
    if (!activeDateStr) return <span className="text-slate-400 text-xs font-bold">N/A</span>;

    const d = new Date(activeDateStr);
    if (isNaN(d.getTime())) return <span className="text-slate-400 text-xs font-bold">N/A</span>;

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const targetDate = new Date(d);
    targetDate.setHours(0, 0, 0, 0);

    const isOverdue = targetDate < today;
    const isToday = targetDate.getTime() === today.getTime();

    return (
      <div className="flex flex-col">
        <Badge className={cn(
          "rounded-xl px-2.5 py-1 text-xs font-bold w-fit flex items-center gap-1 select-none border",
          isOverdue 
            ? "bg-rose-50/70 text-rose-600 border-rose-200/50 dark:bg-rose-950/20 dark:text-rose-400 dark:border-rose-900/30" 
            : isToday 
            ? "bg-amber-50/70 text-amber-600 border-amber-200/50 dark:bg-amber-950/20 dark:text-amber-400 dark:border-amber-900/30" 
            : "bg-slate-50/70 text-slate-600 border-slate-200/50 dark:bg-slate-900/20 dark:text-slate-400 dark:border-slate-800"
        )}>
          <CalendarDays size={12} className={cn(
            isOverdue ? "text-rose-500" : isToday ? "text-amber-500" : "text-slate-400"
          )} />
          {d.toLocaleDateString("en-US", { day: "2-digit", month: "short" })}
        </Badge>
        {revisedStr && (
          <span className="text-[8px] font-black text-rose-500 uppercase mt-0.5 tracking-widest pl-1">
            Revised
          </span>
        )}
      </div>
    );
  };

  const hasActiveFilters = search || selectedStatus !== "all" || selectedSku !== "all" || selectedDeadline !== "all";

  const handleResetFilters = () => {
    setSearch("");
    setSelectedStatus("all");
    setSelectedSku("all");
    setSelectedDeadline("all");
  };

  if (isLoading) {
    return <PendingListSkeleton />;
  }

  return (
    <div className="space-y-6">
      {/* ================================================= */}
      {/* STATS SECTION */}
      {/* ================================================= */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <StatCard
          label="Pending Tickets"
          value={stats.totalPendingTickets}
          subLabel="Awaiting Plan Allocation"
          icon={<TicketIcon className="h-6 w-6 text-indigo-500" />}
        />
        <StatCard
          label="Pending SKUs"
          value={stats.totalPendingSKUs}
          subLabel="Products to Schedule"
          icon={<Boxes className="h-6 w-6 text-indigo-500" />}
        />
        <StatCard
          label="Total Units Pending"
          value={stats.totalUnits}
          subLabel="Total Production Units"
          icon={<Activity className="h-6 w-6 text-emerald-500" />}
        />
      </div>

      {/* ================================================= */}
      {/* FILTER BAR */}
      {/* ================================================= */}
      <div className="bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-[1.6rem] p-6 shadow-xl space-y-6">
        {/* Search & Sync Row */}
        <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-4">
          <div className="relative flex-1">
            <Search className="absolute left-4 top-3.5 w-4 h-4 text-slate-400" />
            <Input
              type="text"
              placeholder="Search Ticket ID, SKU, Product Name, or Project..."
              className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-850 rounded-xl pl-11 pr-4 py-3 h-12 text-sm text-slate-900 dark:text-white focus:border-indigo-500 outline-none transition-all"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <div className="flex items-center gap-3">
            <Button
              onClick={() => refetch()}
              disabled={isRefetching}
              className="bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl px-6 h-12 font-black uppercase text-[10px] tracking-widest shadow-lg active:scale-95 transition-all flex-shrink-0"
            >
              <RefreshCcw className={`mr-2 h-4 w-4 ${isRefetching ? "animate-spin" : ""}`} />
              Sync Queue
            </Button>
          </div>
        </div>

        {/* Dropdown Filters Row */}
        <div className="flex flex-wrap items-end gap-6 pt-4 border-t border-slate-100 dark:border-slate-900">
          {/* Status Dropdown */}
          <div className="flex flex-col gap-1.5 w-full sm:w-48">
            <label className="text-[10px] font-black uppercase tracking-wider text-slate-400">
              Ticket Status
            </label>
            <Select value={selectedStatus} onValueChange={setSelectedStatus}>
              <SelectTrigger className="h-10 rounded-xl border border-slate-200 bg-slate-50 dark:bg-slate-900 dark:border-slate-800 text-xs font-bold">
                <SelectValue placeholder="All Statuses" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Statuses</SelectItem>
                {uniqueStatuses.map((status) => (
                  <SelectItem key={status} value={status}>
                    {status}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* SKU Dropdown */}
          <div className="flex flex-col gap-1.5 w-full sm:w-64">
            <label className="text-[10px] font-black uppercase tracking-wider text-slate-400">
              Filter by SKU
            </label>
            <Select value={selectedSku} onValueChange={setSelectedSku}>
              <SelectTrigger className="h-10 rounded-xl border border-slate-200 bg-slate-50 dark:bg-slate-900 dark:border-slate-800 text-xs font-bold">
                <SelectValue placeholder="All SKUs" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All SKUs</SelectItem>
                {uniqueSkus.map((sku) => (
                  <SelectItem key={sku} value={sku}>
                    {sku}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Timeline Dropdown */}
          <div className="flex flex-col gap-1.5 w-full sm:w-48">
            <label className="text-[10px] font-black uppercase tracking-wider text-slate-400">
              Timeline
            </label>
            <Select value={selectedDeadline} onValueChange={setSelectedDeadline}>
              <SelectTrigger className="h-10 rounded-xl border border-slate-200 bg-slate-50 dark:bg-slate-900 dark:border-slate-800 text-xs font-bold">
                <SelectValue placeholder="All Deadlines" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Deadlines</SelectItem>
                <SelectItem value="overdue">Overdue</SelectItem>
                <SelectItem value="today">Due Today</SelectItem>
                <SelectItem value="upcoming">Upcoming</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Reset Filters */}
          {hasActiveFilters && (
            <button
              onClick={handleResetFilters}
              className="text-xs font-black text-rose-500 hover:text-rose-600 transition-colors uppercase tracking-widest flex items-center gap-1.5 h-10 select-none pb-0.5 ml-auto self-end"
            >
              <FilterX size={14} />
              Clear Filters
            </button>
          )}
        </div>
      </div>

      {/* ================================================= */}
      {/* TABLE */}
      {/* ================================================= */}
      <div className="rounded-[1.6rem] overflow-hidden border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 shadow-2xl">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader className="bg-slate-900 dark:bg-black">
              <TableRow className="hover:bg-slate-900 border-none">
                <TableHead className="text-white text-center font-black uppercase text-[10px] tracking-widest h-16 w-[120px]">
                  Ticket ID
                </TableHead>
                <TableHead className="text-white font-black uppercase text-[10px] tracking-widest min-w-[200px]">
                  Project Name
                </TableHead>
                <TableHead className="text-white font-black uppercase text-[10px] tracking-widest min-w-[280px]">
                  SKU / Product
                </TableHead>
                <TableHead className="text-white text-center font-black uppercase text-[10px] tracking-widest w-[100px]">
                  Pending Qty
                </TableHead>
                <TableHead className="text-white text-center font-black uppercase text-[10px] tracking-widest w-[140px]">
                  Min Batch
                </TableHead>
                <TableHead className="text-white text-center font-black uppercase text-[10px] tracking-widest w-[140px]">
                  Stock
                </TableHead>
                <TableHead className="text-white font-black uppercase text-[10px] tracking-widest w-[160px]">
                  Deadline
                </TableHead>
                <TableHead className="text-white text-center font-black uppercase text-[10px] tracking-widest w-[140px]">
                  Status
                </TableHead>
              </TableRow>
            </TableHeader>

            <TableBody>
              {filteredItems.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={8} className="h-64 text-center">
                    <div className="flex flex-col items-center justify-center gap-4 text-slate-400">
                      <Inbox size={48} className="text-slate-300" />
                      <p className="text-sm font-black uppercase tracking-widest">
                        No Matching Tickets Found
                      </p>
                      <p className="text-xs text-slate-500 max-w-sm">
                        {hasActiveFilters 
                          ? "Try clearing or adjusting your search filters to find what you're looking for." 
                          : "All production tickets have been allocated to manufacturing plans."}
                      </p>
                    </div>
                  </TableCell>
                </TableRow>
              ) : (
                filteredItems.map((row: any, index: number) => (
                  <TableRow
                    key={row.ticket_sku_id || index}
                    className="group border-b border-slate-100 dark:border-slate-900 hover:bg-indigo-50/30 transition-all"
                  >
                    {/* TICKET ID */}
                    <TableCell className="text-center">
                      <Link href={`/project-house/sub_project/${row.ticket_id}`}>
                        <div className="inline-flex items-center gap-2 bg-slate-900 text-white px-3 py-2 rounded-xl font-black text-xs hover:scale-105 transition-all select-none">
                          <TicketIcon size={12} />
                          #{row.ticket_id}
                        </div>
                      </Link>
                    </TableCell>

                    {/* PROJECT NAME */}
                    <TableCell className="font-bold text-slate-800 dark:text-slate-200">
                      <div className="flex flex-col">
                        <span className="text-[13px] uppercase tracking-tight line-clamp-1">
                          {row.project_name || "N/A"}
                        </span>
                        <span className="text-[10px] font-bold text-slate-400 uppercase mt-0.5">
                          {row.status || "Raised"}
                        </span>
                      </div>
                    </TableCell>

                    {/* SKU / PRODUCT */}
                    <TableCell>
                      <div className="flex items-center gap-4">
                        <div className="h-12 w-12 rounded-xl overflow-hidden border bg-white shadow-md flex-shrink-0">
                          {row.image_url ? (
                            <img
                              src={row.image_url}
                              alt=""
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <div className="h-full w-full flex items-center justify-center bg-slate-50">
                              <Package size={16} className="text-slate-400" />
                            </div>
                          )}
                        </div>
                        <div className="flex flex-col min-w-0">
                          <span className="text-[13px] font-black uppercase text-slate-900 dark:text-white truncate">
                            {row.sku_code}
                          </span>
                          <span className="text-[10px] font-bold text-slate-500 truncate">
                            {row.product_name}
                          </span>
                        </div>
                      </div>
                    </TableCell>

                    {/* PENDING QTY */}
                    <TableCell className="text-center font-black text-indigo-600 text-base">
                      {row.qty}
                    </TableCell>

                    {/* MIN BATCH */}
                    <TableCell className="text-center font-bold text-slate-700 dark:text-slate-300">
                      {row.min_batch_qty || 1}
                    </TableCell>

                    {/* STOCK */}
                    <TableCell className="text-center font-bold">
                      {getStockBadge(row.available_stock || 0, row.qty)}
                    </TableCell>

                    {/* DEADLINE */}
                    <TableCell>
                      {getDeadlineBadge(row.deadline_date, row.revised_deadline)}
                    </TableCell>

                    {/* STATUS */}
                    <TableCell className="text-center">
                      <Badge className="bg-amber-500/10 text-amber-500 dark:bg-amber-950/20 dark:text-amber-400 border border-amber-200/50 dark:border-amber-900/30 rounded-xl px-3 py-1.5 font-bold text-[10px] uppercase tracking-wider select-none">
                        Unassigned
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      </div>
    </div>
  );
}

// --- STAT CARD COMPONENT ---
function StatCard({
  label,
  value,
  subLabel,
  icon,
}: {
  label: string;
  value: number | string;
  subLabel: string;
  icon: React.ReactNode;
}) {
  return (
    <div className="bg-white dark:bg-slate-950 rounded-[2rem] border border-slate-200 dark:border-slate-800 p-6 flex items-center justify-between shadow-xl hover:bg-slate-50/50 dark:hover:bg-slate-900/20 transition-all select-none">
      <div className="space-y-1">
        <p className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em]">
          {label}
        </p>
        <h3 className="text-3xl font-black text-slate-900 dark:text-white tracking-tighter">
          {value}
        </h3>
        <p className="text-[9px] font-bold text-slate-500 italic">{subLabel}</p>
      </div>
      <div className="h-12 w-12 bg-indigo-50/80 dark:bg-indigo-950/50 rounded-2xl flex items-center justify-center border border-indigo-100 dark:border-indigo-900/30">
        {icon}
      </div>
    </div>
  );
}

// --- SKELETON LOADER ---
function PendingListSkeleton() {
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {[1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-28 rounded-[2rem] w-full" />
        ))}
      </div>
      <Skeleton className="h-20 w-full rounded-2xl" />
      <Skeleton className="h-96 w-full rounded-[2.5rem]" />
    </div>
  );
}
