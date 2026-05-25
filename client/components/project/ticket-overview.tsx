"use client";

import React, { useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { cn } from "@/lib/utils";
import {
  TicketCheck,
  AlertTriangle,
  Clock,
  Users,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Filter,
  RefreshCw,
  Layers,
  GitBranch,
  Timer,
  TrendingUp,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
} from "lucide-react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { TicketServices } from "@/middleware/services/project-house/ticketServices";

/* ─────────────────── Types ─────────────────── */
interface SLA {
  age_hours: number;
  acceptance_hours: number | null;
  resolution_hours: number | null;
  is_overdue: boolean;
  days_to_deadline: number | null;
  effective_deadline: string | null;
}

interface OverviewTicket {
  project_id: number;
  project_name: string;
  ticket_type: string;
  channel: string | null;
  status: string;
  owner_id: number;
  owner_name: string;
  requester_id: number;
  requester_name: string;
  assigned_department: string | null;
  parent_id: number | null;
  created_at: string;
  start_date: string | null;
  completion_date: string | null;
  deadline_date: string | null;
  revised_deadline: string | null;
  sla: SLA;
  sub_ticket_count?: number;
  sub_tickets?: OverviewTicket[];
}

interface OwnerStat {
  user_id: number;
  user_name: string;
  total_open: number;
  total_overdue: number;
  avg_acceptance_hours: number | null;
  avg_resolution_hours: number | null;
}

interface Summary {
  total_open_main: number;
  total_open_sub: number;
  total_overdue: number;
  by_type: Record<string, number>;
  by_status: Record<string, number>;
}

interface OverviewData {
  tickets: OverviewTicket[];
  owners: OwnerStat[];
  summary: Summary;
}

/* ── Sort direction type ── */
type SortDir = "delay-first" | "left-first";

/* ─────────────── Helpers ──────────────── */
const formatHours = (h: number | null): string => {
  if (h === null || h === undefined) return "—";
  if (h < 1) return `${Math.round(h * 60)}m`;
  if (h < 24) return `${Math.round(h)}h`;
  const d = Math.floor(h / 24);
  const rem = Math.round(h % 24);
  return rem > 0 ? `${d}d ${rem}h` : `${d}d`;
};

const formatDate = (d: string | null | undefined): string => {
  if (!d) return "—";
  try {
    return new Date(d).toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "2-digit",
    });
  } catch {
    return d;
  }
};

const statusColor = (status: string): string => {
  switch (status) {
    case "Raised":
      return "bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/30";
    case "Accepted":
      return "bg-blue-500/15 text-blue-700 dark:text-blue-400 border-blue-500/30";
    case "Completed":
      return "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30";
    case "Cancelled":
      return "bg-red-500/15 text-red-700 dark:text-red-400 border-red-500/30";
    default:
      return "bg-muted text-muted-foreground border-border";
  }
};

const VIEW_OPTIONS = [
  { value: "all", label: "All Tickets" },
  { value: "main", label: "Main Tickets" },
  { value: "sub", label: "Sub Tickets" },
];

/* ── Get sort value for a ticket (lower = more delayed / higher priority) ── */
function getSortValue(ticket: OverviewTicket): number {
  const dtd = ticket.sla.days_to_deadline;
  if (dtd === null || dtd === undefined) return 99999; // no deadline → goes last
  return dtd; // negative = overdue (sorted first), positive = days remaining
}

/* ── Sort tickets by SLA ── */
function sortBySLA(tickets: OverviewTicket[], dir: SortDir): OverviewTicket[] {
  return [...tickets].sort((a, b) => {
    const va = getSortValue(a);
    const vb = getSortValue(b);
    return dir === "delay-first" ? va - vb : vb - va;
  });
}

/* ── Flatten all tickets (main + nested subs) into a flat array ── */
function flattenAll(tickets: OverviewTicket[]): OverviewTicket[] {
  const flat: OverviewTicket[] = [];
  for (const t of tickets) {
    flat.push(t);
    if (t.sub_tickets) {
      flat.push(...t.sub_tickets);
    }
  }
  return flat;
}

/* ─────────── Loading Skeleton ─────────── */
const OverviewSkeleton = () => (
  <div className="space-y-6 animate-pulse">
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      {[1, 2, 3, 4].map((i) => (
        <div key={i} className="h-28 rounded-xl bg-muted" />
      ))}
    </div>
    <div className="h-12 rounded-lg bg-muted w-full" />
    <div className="space-y-3">
      {[1, 2, 3, 4, 5].map((i) => (
        <div key={i} className="h-16 rounded-lg bg-muted" />
      ))}
    </div>
  </div>
);

/* ═════════════════ MAIN COMPONENT ═════════════════ */
export default function TicketOverview() {
  const [filterDepartment, setFilterDepartment] = useState("All");
  const [filterType, setFilterType] = useState("All");
  const [filterOwner, setFilterOwner] = useState("All");
  const [filterView, setFilterView] = useState<"all" | "main" | "sub">("all");
  const [expandedIds, setExpandedIds] = useState<Set<number>>(new Set());
  const [showOwnerPanel, setShowOwnerPanel] = useState(false);
  const [sortDir, setSortDir] = useState<SortDir>("delay-first");

  /* ── Fetch data ── */
  const {
    data: rawRes,
    isLoading,
    refetch,
    isFetching,
  } = useQuery({
    queryKey: ["ticket-overview"],
    queryFn: () => TicketServices.getTicketOverview(),
    staleTime: 1000 * 60 * 2,
  });

  const overview: OverviewData | null = useMemo(() => {
    if (!rawRes) return null;
    const d = rawRes?.data ?? rawRes;
    if (!d || !d.tickets) return null;
    return d as OverviewData;
  }, [rawRes]);

  /* ── Build a flat list of ALL tickets for filtering (main + sub) ── */
  const allFlat = useMemo(() => {
    if (!overview) return [];
    return flattenAll(overview.tickets);
  }, [overview]);

  const handleDepartmentChange = (dept: string) => {
    setFilterDepartment(dept);
    if (filterType !== "All") {
      let pool = allFlat;
      if (dept !== "All") {
        pool = pool.filter(
          (t) => t.assigned_department?.toLowerCase() === dept.toLowerCase(),
        );
      }
      const typeSet = new Set(pool.map((t) => t.ticket_type).filter(Boolean));
      if (!typeSet.has(filterType)) {
        setFilterType("All");
      }
    }
  };

  /* ── Unique departments from actual data ── */
  const availableDepartments = useMemo(() => {
    if (!allFlat.length) return [];
    const deptSet = new Set(
      allFlat.map((t) => t.assigned_department).filter((d): d is string => !!d),
    );
    return Array.from(deptSet).sort();
  }, [allFlat]);

  /* ── Unique ticket types from actual data ── */
  const availableTypes = useMemo(() => {
    if (!allFlat.length) return [];
    let pool = allFlat;
    if (filterDepartment !== "All") {
      pool = pool.filter(
        (t) =>
          t.assigned_department?.toLowerCase() === filterDepartment.toLowerCase(),
      );
    }
    const typeSet = new Set(pool.map((t) => t.ticket_type).filter(Boolean));
    return Array.from(typeSet).sort();
  }, [allFlat, filterDepartment]);

  /* ── Dynamic ticket type counts based on active filters (except type filter itself) ── */
  const dynamicTypeCounts = useMemo(() => {
    if (!overview || !allFlat.length) return {};
    let pool = allFlat;

    if (filterDepartment !== "All") {
      pool = pool.filter(
        (t) =>
          t.assigned_department?.toLowerCase() === filterDepartment.toLowerCase(),
      );
    }

    if (filterOwner !== "All") {
      const oid = Number(filterOwner);
      pool = pool.filter((t) => t.owner_id === oid);
    }

    if (filterView === "main") {
      pool = pool.filter((t) => t.parent_id === null);
    } else if (filterView === "sub") {
      pool = pool.filter((t) => t.parent_id !== null);
    }

    const counts: Record<string, number> = {};
    for (const t of pool) {
      if (t.ticket_type) {
        counts[t.ticket_type] = (counts[t.ticket_type] || 0) + 1;
      }
    }

    // Ensure the currently selected filterType is present in the object (with 0 if not found)
    if (filterType !== "All" && !(filterType in counts)) {
      counts[filterType] = 0;
    }

    return counts;
  }, [allFlat, filterDepartment, filterOwner, filterView, filterType, overview]);

  /* ── Client-side filtering ── */
  const filtered = useMemo(() => {
    if (!overview) return [];

    let pool = allFlat;

    // 0. Filter by department
    if (filterDepartment !== "All") {
      pool = pool.filter(
        (t) =>
          t.assigned_department?.toLowerCase() === filterDepartment.toLowerCase(),
      );
    }

    // 1. Filter by ticket_type
    if (filterType !== "All") {
      pool = pool.filter((t) => t.ticket_type === filterType);
    }

    // 2. Filter by owner
    if (filterOwner !== "All") {
      const oid = Number(filterOwner);
      pool = pool.filter((t) => t.owner_id === oid);
    }

    // 3. Filter by view (main / sub / all)
    if (filterView === "main") {
      pool = pool.filter((t) => t.parent_id === null);
    } else if (filterView === "sub") {
      pool = pool.filter((t) => t.parent_id !== null);
    }

    // For "all" view: group sub-tickets under their parent
    if (filterView === "all") {
      const mainInPool = pool.filter((t) => t.parent_id === null);
      const subsInPool = pool.filter((t) => t.parent_id !== null);

      // Attach matching subs to their parents
      const result: OverviewTicket[] = mainInPool.map((m) => {
        const matchingSubs = subsInPool.filter((s) => s.parent_id === m.project_id);
        return {
          ...m,
          sub_tickets: matchingSubs,
          sub_ticket_count: matchingSubs.length,
        };
      });

      // Also include orphan subs (sub whose parent is NOT in the pool)
      const parentIdsInPool = new Set(mainInPool.map((m) => m.project_id));
      const orphanSubs = subsInPool.filter(
        (s) => !parentIdsInPool.has(s.parent_id!),
      );
      result.push(...orphanSubs);

      // Sort the result by SLA
      return sortBySLA(result, sortDir);
    }

    // Sort flat lists (main-only or sub-only view)
    return sortBySLA(pool, sortDir);
  }, [overview, allFlat, filterType, filterOwner, filterView, sortDir]);

  /* ── Filtered stats (reactive to filters) ── */
  const filteredStats = useMemo(() => {
    let pool = allFlat;
    if (filterDepartment !== "All") {
      pool = pool.filter(
        (t) =>
          t.assigned_department?.toLowerCase() === filterDepartment.toLowerCase(),
      );
    }
    if (filterType !== "All") {
      pool = pool.filter((t) => t.ticket_type === filterType);
    }
    if (filterOwner !== "All") {
      const oid = Number(filterOwner);
      pool = pool.filter((t) => t.owner_id === oid);
    }

    const mainPool = pool.filter((t) => t.parent_id === null);
    const subPool = pool.filter((t) => t.parent_id !== null);

    const main = mainPool.length;
    const sub = subPool.length;
    const overdue = pool.filter((t) => t.sla?.is_overdue).length;

    const mainOverdue = mainPool.filter((t) => t.sla?.is_overdue).length;
    const subOverdue = subPool.filter((t) => t.sla?.is_overdue).length;

    const mainOverdueDays = mainPool
      .filter((t) => t.sla?.is_overdue && t.sla.days_to_deadline !== null)
      .map((t) => t.sla.days_to_deadline as number);
    const mainOldestOverdue =
      mainOverdueDays.length > 0 ? Math.min(...mainOverdueDays) : null;

    const subOverdueDays = subPool
      .filter((t) => t.sla?.is_overdue && t.sla.days_to_deadline !== null)
      .map((t) => t.sla.days_to_deadline as number);
    const subOldestOverdue =
      subOverdueDays.length > 0 ? Math.min(...subOverdueDays) : null;

    const ownerMap: Record<
      number,
      {
        user_id: number;
        user_name: string;
        total_open: number;
        total_overdue: number;
        acc: number[];
        res: number[];
      }
    > = {};
    for (const t of pool) {
      const oid = t.owner_id;
      if (!ownerMap[oid]) {
        ownerMap[oid] = {
          user_id: oid,
          user_name: t.owner_name,
          total_open: 0,
          total_overdue: 0,
          acc: [],
          res: [],
        };
      }
      ownerMap[oid].total_open += 1;
      if (t.sla?.is_overdue) ownerMap[oid].total_overdue += 1;
      if (t.sla?.acceptance_hours != null)
        ownerMap[oid].acc.push(t.sla.acceptance_hours);
      if (t.sla?.resolution_hours != null)
        ownerMap[oid].res.push(t.sla.resolution_hours);
    }

    const owners: OwnerStat[] = Object.values(ownerMap)
      .map((o) => ({
        user_id: o.user_id,
        user_name: o.user_name,
        total_open: o.total_open,
        total_overdue: o.total_overdue,
        avg_acceptance_hours:
          o.acc.length > 0
            ? Math.round((o.acc.reduce((a, b) => a + b, 0) / o.acc.length) * 10) /
              10
            : null,
        avg_resolution_hours:
          o.res.length > 0
            ? Math.round((o.res.reduce((a, b) => a + b, 0) / o.res.length) * 10) /
              10
            : null,
      }))
      .sort((a, b) => b.total_overdue - a.total_overdue);

    const mainAges = mainPool
      .map((t) => t.sla?.age_hours)
      .filter((h) => h !== null && h !== undefined) as number[];
    const mainAvgAge =
      mainAges.length > 0
        ? mainAges.reduce((a, b) => a + b, 0) / mainAges.length
        : null;

    const subAges = subPool
      .map((t) => t.sla?.age_hours)
      .filter((h) => h !== null && h !== undefined) as number[];
    const subAvgAge =
      subAges.length > 0
        ? subAges.reduce((a, b) => a + b, 0) / subAges.length
        : null;

    const totalAges = pool
      .map((t) => t.sla?.age_hours)
      .filter((h) => h !== null && h !== undefined) as number[];
    const totalAvgAge =
      totalAges.length > 0
        ? totalAges.reduce((a, b) => a + b, 0) / totalAges.length
        : null;

    return {
      main,
      sub,
      overdue,
      mainOverdue,
      subOverdue,
      mainOldestOverdue,
      subOldestOverdue,
      mainAvgAge,
      subAvgAge,
      totalAvgAge,
      owners,
      total: pool.length,
    };
  }, [allFlat, filterDepartment, filterType, filterOwner]);

  /* ── Unique owners for dropdown ── */
  const ownerOptions = useMemo(() => {
    if (!overview) return [];
    const ownerMap = new Map<number, string>();
    for (const t of allFlat) {
      if (!ownerMap.has(t.owner_id)) {
        ownerMap.set(t.owner_id, t.owner_name);
      }
    }
    return Array.from(ownerMap.entries())
      .map(([id, name]) => ({ value: String(id), label: name }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [overview, allFlat]);

  /* ── Toggle tree node ── */
  const toggleExpand = (id: number) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  /* ── Toggle sort direction ── */
  const toggleSort = () => {
    setSortDir((prev) => (prev === "delay-first" ? "left-first" : "delay-first"));
  };

  const hasActiveFilter =
    filterDepartment !== "All" || filterType !== "All" || filterOwner !== "All";

  if (isLoading) {
    return (
      <div className="max-w-[1400px] mx-auto">
        <h1 className="text-2xl font-bold mb-6 text-foreground">
          Project Overview
        </h1>
        <OverviewSkeleton />
      </div>
    );
  }

  if (!overview) {
    return (
      <div className="max-w-[1400px] mx-auto text-center py-20 text-muted-foreground">
        <p className="text-lg">No overview data available.</p>
      </div>
    );
  }

  const { summary } = overview;

  return (
    <div className="max-w-[1400px] mx-auto space-y-6">
      {/* ═══ Header ═══ */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-foreground tracking-tight">
            Project Overview
          </h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            All open tickets with SLA tracking
          </p>
        </div>
        <div className="flex items-center gap-2">
          {hasActiveFilter && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setFilterDepartment("All");
                setFilterType("All");
                setFilterOwner("All");
                setFilterView("all");
              }}
              className="text-muted-foreground hover:text-foreground gap-1 text-xs"
            >
              Clear filters
            </Button>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={() => refetch()}
            disabled={isFetching}
            className="gap-2"
          >
            <RefreshCw className={cn("h-4 w-4", isFetching && "animate-spin")} />
            Refresh
          </Button>
        </div>
      </div>

      {/* ═══ Summary Cards ═══ */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <SummaryCard
          icon={<TicketCheck className="h-5 w-5" />}
          label="Open Main Tickets"
          accent="blue"
        >
          <div className="flex items-baseline gap-2 mt-1">
            <span className="text-3xl font-bold text-foreground tabular-nums">
              {filteredStats.main}
            </span>
            <span className="text-xs text-muted-foreground">total open</span>
          </div>
          <div className="flex items-center gap-2 mt-2 text-xs flex-wrap">
            <span className="inline-flex items-center gap-1 font-semibold text-red-600 dark:text-red-400">
              <AlertTriangle className="h-3 w-3" />
              {filteredStats.mainOverdue} overdue
            </span>
            {filteredStats.mainOldestOverdue !== null && (
              <>
                <span className="text-muted-foreground">•</span>
                <span className="text-muted-foreground font-medium flex items-center gap-1">
                  <Clock className="h-3 w-3" />
                  {Math.abs(filteredStats.mainOldestOverdue)}d overdue
                </span>
              </>
            )}
            {filteredStats.mainAvgAge !== null && (
              <>
                <span className="text-muted-foreground">•</span>
                <span
                  className="text-muted-foreground font-medium flex items-center gap-1"
                  title="Average age of open main tickets"
                >
                  <Timer className="h-3 w-3" />
                  {formatHours(filteredStats.mainAvgAge)} avg age
                </span>
              </>
            )}
          </div>
        </SummaryCard>

        <SummaryCard
          icon={<GitBranch className="h-5 w-5" />}
          label="Open Sub Tickets"
          accent="violet"
        >
          <div className="flex items-baseline gap-2 mt-1">
            <span className="text-3xl font-bold text-foreground tabular-nums">
              {filteredStats.sub}
            </span>
            <span className="text-xs text-muted-foreground">total open</span>
          </div>
          <div className="flex items-center gap-2 mt-2 text-xs flex-wrap">
            <span className="inline-flex items-center gap-1 font-semibold text-red-600 dark:text-red-400">
              <AlertTriangle className="h-3 w-3" />
              {filteredStats.subOverdue} overdue
            </span>
            {filteredStats.subOldestOverdue !== null && (
              <>
                <span className="text-muted-foreground">•</span>
                <span className="text-muted-foreground font-medium flex items-center gap-1">
                  <Clock className="h-3 w-3" />
                  {Math.abs(filteredStats.subOldestOverdue)}d overdue
                </span>
              </>
            )}
            {filteredStats.subAvgAge !== null && (
              <>
                <span className="text-muted-foreground">•</span>
                <span
                  className="text-muted-foreground font-medium flex items-center gap-1"
                  title="Average age of open sub tickets"
                >
                  <Timer className="h-3 w-3" />
                  {formatHours(filteredStats.subAvgAge)} avg age
                </span>
              </>
            )}
          </div>
        </SummaryCard>

        <SummaryCard
          icon={<Users className="h-5 w-5" />}
          label="Active Owners"
          accent="emerald"
        >
          <div className="flex items-baseline gap-2 mt-1">
            <span className="text-3xl font-bold text-foreground tabular-nums">
              {filteredStats.owners.length}
            </span>
            <span className="text-xs text-muted-foreground">active</span>
          </div>
          <div className="flex items-center gap-2 mt-2 text-xs flex-wrap">
            <span className="text-muted-foreground">
              Total open: {filteredStats.total}
            </span>
            {filteredStats.totalAvgAge !== null && (
              <>
                <span className="text-muted-foreground">•</span>
                <span
                  className="text-muted-foreground font-medium flex items-center gap-1"
                  title="Average age of all open tickets"
                >
                  <Timer className="h-3 w-3" />
                  {formatHours(filteredStats.totalAvgAge)} avg age
                </span>
              </>
            )}
          </div>
        </SummaryCard>
      </div>

      {/* ═══ Ticket Type Breakdown ═══ */}
      {Object.keys(dynamicTypeCounts).length > 0 && (
        <div className="flex flex-wrap gap-2">
          {Object.entries(dynamicTypeCounts)
            .sort(([, a], [, b]) => b - a)
            .map(([type, count]) => (
              <button
                key={type}
                onClick={() => setFilterType(filterType === type ? "All" : type)}
                className={cn(
                  "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border transition-all cursor-pointer",
                  filterType === type
                    ? "bg-primary text-primary-foreground border-primary shadow-sm"
                    : "bg-card text-card-foreground border-border hover:bg-accent hover:text-accent-foreground",
                )}
              >
                {type}
                <span
                  className={cn(
                    "min-w-[20px] h-5 flex items-center justify-center rounded-full text-[10px] font-bold",
                    filterType === type
                      ? "bg-primary-foreground/20 text-primary-foreground"
                      : "bg-muted text-muted-foreground",
                  )}
                >
                  {count}
                </span>
              </button>
            ))}
        </div>
      )}

      {/* ═══ Filter Bar ═══ */}
      <div className="flex flex-wrap items-center gap-3 p-3 rounded-xl bg-card border border-border">
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Filter className="h-4 w-4" />
          <span className="font-medium">Filters</span>
        </div>

        {/* Department */}
        <Select value={filterDepartment} onValueChange={handleDepartmentChange}>
          <SelectTrigger className="w-[180px]">
            <SelectValue placeholder="Department" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="All">All Departments</SelectItem>
            {availableDepartments.map((d) => (
              <SelectItem key={d} value={d}>
                {d}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        {/* Ticket Type */}
        <Select value={filterType} onValueChange={setFilterType}>
          <SelectTrigger className="w-[180px]">
            <SelectValue placeholder="Ticket Type" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="All">All Types</SelectItem>
            {availableTypes.map((t) => (
              <SelectItem key={t} value={t}>
                {t}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        {/* Owner */}
        <Select value={filterOwner} onValueChange={setFilterOwner}>
          <SelectTrigger className="w-[180px]">
            <SelectValue placeholder="Owner" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="All">All Owners</SelectItem>
            {ownerOptions.map((o) => (
              <SelectItem key={o.value} value={o.value}>
                {o.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        {/* View */}
        <Select
          value={filterView}
          onValueChange={(v) => setFilterView(v as "all" | "main" | "sub")}
        >
          <SelectTrigger className="w-[160px]">
            <SelectValue placeholder="View" />
          </SelectTrigger>
          <SelectContent>
            {VIEW_OPTIONS.map((v) => (
              <SelectItem key={v.value} value={v.value}>
                {v.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        {/* Owner Panel Toggle */}
        <Button
          variant={showOwnerPanel ? "default" : "outline"}
          size="sm"
          onClick={() => setShowOwnerPanel(!showOwnerPanel)}
          className="ml-auto gap-2"
        >
          <TrendingUp className="h-4 w-4" />
          Owner SLA
        </Button>
      </div>

      {/* ═══ Owner SLA Panel ═══ */}
      {showOwnerPanel && (
        <div className="rounded-xl border border-border bg-card overflow-hidden">
          <div className="px-4 py-3 border-b border-border bg-muted/40">
            <h2 className="text-sm font-semibold text-foreground flex items-center gap-2">
              <Users className="h-4 w-4" />
              Owner-wise SLA Summary
              {hasActiveFilter && (
                <span className="text-xs font-normal text-muted-foreground">
                  (filtered)
                </span>
              )}
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-muted-foreground">
                  <th className="text-left px-4 py-2.5 font-medium">Owner</th>
                  <th className="text-center px-4 py-2.5 font-medium">Open</th>
                  <th className="text-center px-4 py-2.5 font-medium">Overdue</th>
                  <th className="text-center px-4 py-2.5 font-medium">
                    Avg Acceptance
                  </th>
                  <th className="text-center px-4 py-2.5 font-medium">
                    Avg Resolution
                  </th>
                  <th className="text-center px-4 py-2.5 font-medium">Action</th>
                </tr>
              </thead>
              <tbody>
                {filteredStats.owners.map((o) => (
                  <tr
                    key={o.user_id}
                    className="border-b border-border/50 hover:bg-accent/40 transition-colors"
                  >
                    <td className="px-4 py-2.5 font-medium text-foreground">
                      {o.user_name}
                    </td>
                    <td className="text-center px-4 py-2.5">
                      <span className="inline-flex items-center justify-center min-w-[24px] h-6 rounded-full bg-blue-500/15 text-blue-700 dark:text-blue-400 text-xs font-semibold px-2">
                        {o.total_open}
                      </span>
                    </td>
                    <td className="text-center px-4 py-2.5">
                      <span
                        className={cn(
                          "inline-flex items-center justify-center min-w-[24px] h-6 rounded-full text-xs font-semibold px-2",
                          o.total_overdue > 0
                            ? "bg-red-500/15 text-red-700 dark:text-red-400"
                            : "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400",
                        )}
                      >
                        {o.total_overdue}
                      </span>
                    </td>
                    <td className="text-center px-4 py-2.5 text-muted-foreground">
                      {formatHours(o.avg_acceptance_hours)}
                    </td>
                    <td className="text-center px-4 py-2.5 text-muted-foreground">
                      {formatHours(o.avg_resolution_hours)}
                    </td>
                    <td className="text-center px-4 py-2.5">
                      <button
                        onClick={() => {
                          setFilterOwner(String(o.user_id));
                          setShowOwnerPanel(false);
                        }}
                        className="text-xs text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                      >
                        View Tickets
                      </button>
                    </td>
                  </tr>
                ))}
                {filteredStats.owners.length === 0 && (
                  <tr>
                    <td
                      colSpan={6}
                      className="text-center py-6 text-muted-foreground"
                    >
                      No owners match the current filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ═══ Ticket count + Sort indicator ═══ */}
      <div className="flex items-center justify-between">
        <span className="text-xs text-muted-foreground">
          Showing {filtered.length} ticket{filtered.length !== 1 ? "s" : ""}
          {hasActiveFilter && (
            <span className="ml-1">
              (Total: {filteredStats.main + filteredStats.sub} —{" "}
              {filteredStats.main} main, {filteredStats.sub} sub)
            </span>
          )}
        </span>
        <span className="text-xs text-muted-foreground flex items-center gap-1">
          Sorted by:{" "}
          <span className="font-medium text-foreground">
            {sortDir === "delay-first" ? "Most Delayed ↓" : "Most Left ↓"}
          </span>
        </span>
      </div>

      {/* ═══ Ticket List ═══ */}
      <div className="rounded-xl border border-border bg-card overflow-hidden">
        {/* Header */}
        <div className="hidden md:grid grid-cols-[60px_1fr_100px_110px_90px_130px_80px_100px_40px] gap-2 px-4 py-2.5 bg-muted/50 border-b border-border text-xs font-medium text-muted-foreground uppercase tracking-wider">
          <span>ID</span>
          <span>Ticket</span>
          <span>Type</span>
          <span>Owner</span>
          <span>Status</span>
          <span>Deadline</span>
          <span>Age</span>
          {/* SLA Header — clickable to toggle sort */}
          <button
            onClick={toggleSort}
            className="flex items-center gap-1 cursor-pointer hover:text-foreground transition-colors text-left uppercase tracking-wider"
            title={
              sortDir === "delay-first"
                ? "Sorted: Most Delayed first — Click to reverse"
                : "Sorted: Most Days Left first — Click to reverse"
            }
          >
            SLA
            {sortDir === "delay-first" ? (
              <ArrowDown className="h-3 w-3" />
            ) : (
              <ArrowUp className="h-3 w-3" />
            )}
          </button>
          <span></span>
        </div>

        {filtered.length === 0 && (
          <div className="text-center py-12 text-muted-foreground">
            <Layers className="h-10 w-10 mx-auto mb-3 opacity-40" />
            <p>No tickets match your filters.</p>
          </div>
        )}

        {filtered.map((ticket) => (
          <TicketRow
            key={ticket.project_id}
            ticket={ticket}
            expandedIds={expandedIds}
            toggleExpand={toggleExpand}
            depth={0}
          />
        ))}
      </div>
    </div>
  );
}

/* ═════════════ Summary Card ═════════════ */
function SummaryCard({
  icon,
  label,
  children,
  accent,
}: {
  icon: React.ReactNode;
  label: string;
  children: React.ReactNode;
  accent: "blue" | "violet" | "red" | "emerald";
}) {
  const colors: Record<string, string> = {
    blue: "from-blue-500/10 to-blue-600/5 border-blue-500/20 [&_svg]:text-blue-600 dark:[&_svg]:text-blue-400",
    violet:
      "from-violet-500/10 to-violet-600/5 border-violet-500/20 [&_svg]:text-violet-600 dark:[&_svg]:text-violet-400",
    red: "from-red-500/10 to-red-600/5 border-red-500/20 [&_svg]:text-red-600 dark:[&_svg]:text-red-400",
    emerald:
      "from-emerald-500/10 to-emerald-600/5 border-emerald-500/20 [&_svg]:text-emerald-600 dark:[&_svg]:text-emerald-400",
  };

  return (
    <div
      className={cn(
        "relative rounded-xl border bg-gradient-to-br p-5 flex flex-col gap-2 overflow-hidden transition-shadow hover:shadow-md",
        colors[accent],
      )}
    >
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
          {label}
        </span>
        {icon}
      </div>
      {children}
    </div>
  );
}

/* ═════════════ Ticket Row ═════════════ */
function TicketRow({
  ticket,
  expandedIds,
  toggleExpand,
  depth,
}: {
  ticket: OverviewTicket;
  expandedIds: Set<number>;
  toggleExpand: (id: number) => void;
  depth: number;
}) {
  const hasSubs =
    (ticket.sub_tickets && ticket.sub_tickets.length > 0) ||
    (ticket.sub_ticket_count && ticket.sub_ticket_count > 0);
  const isExpanded = expandedIds.has(ticket.project_id);
  const sla = ticket.sla;
  const isSub = ticket.parent_id !== null;
  const hasRevised = !!ticket.revised_deadline;

  return (
    <>
      <div
        className={cn(
          "grid grid-cols-1 md:grid-cols-[60px_1fr_100px_110px_90px_130px_80px_100px_40px] gap-2 px-4 py-3 border-b border-border/50 items-center transition-colors",
          sla.is_overdue
            ? "bg-red-500/[0.04] hover:bg-red-500/[0.08] dark:bg-red-500/[0.06] dark:hover:bg-red-500/[0.1]"
            : "hover:bg-accent/40",
          depth > 0 && "bg-muted/30",
        )}
        style={{
          paddingLeft: depth > 0 ? `${16 + depth * 24}px` : undefined,
        }}
      >
        {/* ID + expand toggle */}
        <div className="flex items-center gap-1">
          {hasSubs ? (
            <button
              onClick={() => toggleExpand(ticket.project_id)}
              className="p-0.5 rounded hover:bg-accent transition-colors cursor-pointer"
            >
              {isExpanded ? (
                <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />
              )}
            </button>
          ) : (
            <span className="w-4" />
          )}
          <Link
            href={`/project-house/Tickets`}
            className="text-sm font-semibold text-blue-600 dark:text-blue-400 hover:underline"
            title={`Open ticket #${ticket.project_id}`}
          >
            #{ticket.project_id}
          </Link>
        </div>

        {/* Name */}
        <div className="flex items-center gap-2 min-w-0">
          {isSub && (
            <GitBranch className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
          )}
          <span className="text-sm text-foreground truncate font-medium">
            {ticket.project_name || "—"}
          </span>
          <span className="md:hidden text-xs text-muted-foreground">
            · {ticket.ticket_type}
          </span>
        </div>

        {/* Type */}
        <span className="hidden md:block text-xs text-muted-foreground truncate">
          {ticket.ticket_type}
        </span>

        {/* Owner */}
        <span
          className="hidden md:block text-xs text-foreground truncate"
          title={ticket.owner_name}
        >
          {ticket.owner_name}
        </span>

        {/* Status */}
        <div className="hidden md:block">
          <span
            className={cn(
              "inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium border",
              statusColor(ticket.status),
            )}
          >
            {ticket.status}
          </span>
        </div>

        {/* Deadline — show revised if present, with original below */}
        <div className="hidden md:block">
          {hasRevised ? (
            <div className="flex flex-col">
              <span
                className={cn(
                  "text-xs font-semibold",
                  sla.is_overdue
                    ? "text-red-600 dark:text-red-400"
                    : "text-foreground",
                )}
                title="Revised deadline"
              >
                {formatDate(ticket.revised_deadline)}
                <span className="ml-1 text-[9px] font-normal text-amber-600 dark:text-amber-400">
                  (Rev)
                </span>
              </span>
              <span
                className="text-[10px] text-muted-foreground line-through"
                title="Original deadline"
              >
                {formatDate(ticket.deadline_date)}
              </span>
            </div>
          ) : (
            <span
              className={cn(
                "text-xs",
                sla.is_overdue
                  ? "text-red-600 dark:text-red-400 font-semibold"
                  : "text-muted-foreground",
              )}
            >
              {formatDate(ticket.deadline_date)}
            </span>
          )}
        </div>

        {/* Age */}
        <span className="hidden md:flex items-center gap-1 text-xs text-muted-foreground">
          <Clock className="h-3 w-3" />
          {formatHours(sla.age_hours)}
        </span>

        {/* SLA Badge — "delay" instead of "late" */}
        <div className="hidden md:flex justify-center">
          {sla.is_overdue ? (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-500/15 text-red-700 dark:text-red-400 border border-red-500/30">
              <AlertTriangle className="h-3 w-3" />
              {Math.abs(sla.days_to_deadline ?? 0)}d delay
            </span>
          ) : sla.days_to_deadline !== null && sla.days_to_deadline <= 2 ? (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/15 text-amber-700 dark:text-amber-400 border border-amber-500/30">
              <Timer className="h-3 w-3" />
              {sla.days_to_deadline}d left
            </span>
          ) : sla.days_to_deadline !== null ? (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30">
              {sla.days_to_deadline}d left
            </span>
          ) : (
            <span className="text-xs text-muted-foreground">—</span>
          )}
        </div>

        {/* Link — go to tickets listing page */}
        <div className="hidden md:flex justify-end">
          <Link
            href={`/project-house/Tickets`}
            className="p-1 rounded hover:bg-accent transition-colors"
            title={`Open ticket #${ticket.project_id}`}
          >
            <ExternalLink className="h-3.5 w-3.5 text-muted-foreground" />
          </Link>
        </div>
      </div>

      {/* ── Expanded Sub-Tickets (Tree) ── */}
      {isExpanded &&
        ticket.sub_tickets?.map((sub) => (
          <TicketRow
            key={sub.project_id}
            ticket={sub}
            expandedIds={expandedIds}
            toggleExpand={toggleExpand}
            depth={depth + 1}
          />
        ))}
    </>
  );
}
