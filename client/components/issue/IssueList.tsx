"use client";

import React, { useState, useMemo, memo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  MoreHorizontal,
  RefreshCw,
  Search,
  Filter,
  CheckCircle2,
  Clock,
  AlertTriangle,
  UserPlus,
  AlertCircle,
  History,
  FileText,
  ChevronLeft,
  ChevronRight,
  Eye,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { IssueService, UsersService } from "@/middleware";
import { formatDistanceToNow } from "date-fns";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import RaiseIssueDialog from "./RaiseIssueDialog";
import { DialogTrigger } from "@/components/ui/dialog";

const statusColors: Record<string, string> = {
  open: "bg-red-500/10 text-red-600 dark:text-red-400 border-red-200 dark:border-red-900/50",
  in_progress:
    "bg-yellow-500/10 text-yellow-600 dark:text-yellow-400 border-yellow-200 dark:border-yellow-900/50",
  resolved:
    "bg-green-500/10 text-green-600 dark:text-green-400 border-green-200 dark:border-green-900/50",
  closed:
    "bg-slate-500/10 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-800",
};

const priorityColors: Record<string, string> = {
  low: "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400",
  medium: "bg-blue-100 text-blue-600 dark:bg-blue-900/30 dark:text-blue-400",
  high: "bg-orange-100 text-orange-600 dark:bg-orange-900/30 dark:text-orange-400",
  urgent: "bg-red-100 text-red-600 dark:bg-red-900/30 dark:text-red-400",
};

// --- Sub-component for individual rows (Memoized) ---
const IssueRow = memo(
  ({
    issue,
    isSelected,
    toggleSelect,
    handleBatchUpdate,
    users,
    userSearch,
    setUserSearch,
  }: any) => {
    const displayName = issue.owner_name !== "Unassigned" ? issue.owner_name : "";

    const reporter = useMemo(() => {
      if (!issue.reporter_id) return "System";
      const isNumeric = /^\d+$/.test(issue.reporter_id);
      if (isNumeric) {
        const user = users.find(
          (u: any) => u.id.toString() === issue.reporter_id.toString(),
        );
        if (user) {
          return (
            user.name || user.email?.split("@")[0] || `User ${issue.reporter_id}`
          );
        }
      }
      return issue.reporter_id.replace("SYSTEM_", "").replace("_", " ");
    }, [issue.reporter_id, users]);

    return (
      <TableRow
        className={cn(
          "hover:bg-muted/30 transition-colors group",
          isSelected && "bg-primary/5",
        )}
      >
        <TableCell className="text-center">
          <Checkbox
            checked={isSelected}
            onCheckedChange={() => toggleSelect(issue.id)}
          />
        </TableCell>
        <TableCell className="font-mono text-[10px] text-muted-foreground font-bold">
          #{issue.id}
        </TableCell>
        <TableCell>
          <div className="flex flex-col">
            <span className="text-[10px] font-bold text-muted-foreground uppercase opacity-70">
              {issue.issue_type}
            </span>
            <span className="font-mono text-sm font-semibold">
              {issue.reference_id}
            </span>
            <span className="text-[9px] text-muted-foreground uppercase">
              {issue.reference_type}
            </span>
          </div>
        </TableCell>
        <TableCell className="max-w-md">
          <Dialog>
            <DialogTrigger asChild>
              <div className="line-clamp-1 text-sm cursor-pointer hover:text-primary transition-colors flex items-center gap-2 group/desc">
                <span>{issue.description || "—"}</span>
                <Eye className="w-3 h-3 opacity-0 group-hover/desc:opacity-100 transition-opacity" />
              </div>
            </DialogTrigger>
            <DialogContent className="max-w-2xl">
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2 text-lg font-bold">
                  <FileText className="w-5 h-5 text-primary" />
                  Full Description
                </DialogTitle>
              </DialogHeader>
              <div className="max-h-[50vh] overflow-y-auto mt-4 p-4 bg-muted/30 rounded-lg border border-border/50">
                <p className="text-sm leading-relaxed whitespace-pre-wrap pb-4">
                  {issue.description || "No description provided."}
                </p>
              </div>
            </DialogContent>
          </Dialog>
        </TableCell>
        <TableCell>
          <div className="flex items-center gap-2">
            <div className="w-5 h-5 rounded-full bg-primary/10 text-primary text-[9px] flex items-center justify-center font-bold uppercase transition-all ring-1 ring-primary/20">
              {reporter ? reporter[0] : "S"}
            </div>
            <span className="text-[11px] font-bold tracking-tight text-foreground/80">
              {reporter}
            </span>
          </div>
        </TableCell>
        <TableCell>
          <div className="flex items-center gap-2">
            <div
              className={cn(
                "w-6 h-6 rounded-md flex items-center justify-center text-[10px] font-black uppercase transition-all ring-1 ring-border shadow-sm",
                displayName
                  ? "bg-secondary text-secondary-foreground"
                  : "bg-muted/50 text-muted-foreground border-dashed border",
              )}
            >
              {displayName ? displayName[0] : "?"}
            </div>
            <span
              className={cn(
                "text-[11px] font-bold tracking-tight",
                !displayName
                  ? "text-muted-foreground/60 italic font-medium"
                  : "text-foreground/80",
              )}
            >
              {displayName || "Not Assigned"}
            </span>
          </div>
        </TableCell>
        <TableCell className="text-center">
          <div className="inline-flex items-center px-2 py-0.5 rounded bg-muted/50 border text-[10px] font-mono font-bold">
            {issue.report_count}
          </div>
        </TableCell>
        <TableCell>
          <Badge
            className={cn(
              "capitalize text-[10px] px-1.5 h-5",
              statusColors[issue.status],
            )}
            variant="outline"
          >
            {issue.status.replace("_", " ")}
          </Badge>
        </TableCell>
        <TableCell>
          <Badge
            className={cn(
              "capitalize text-[10px] px-1.5 h-5",
              priorityColors[issue.priority],
            )}
            variant="secondary"
          >
            {issue.priority}
          </Badge>
        </TableCell>
        <TableCell className="text-right text-[10px] text-muted-foreground font-medium">
          {formatDistanceToNow(new Date(issue.created_at), { addSuffix: true })}
        </TableCell>
        <TableCell className="text-right text-[10px] text-muted-foreground font-medium whitespace-nowrap">
          {formatDistanceToNow(new Date(issue.last_reported_at), {
            addSuffix: true,
          })}
        </TableCell>

        {/* Action Menu */}
        <TableCell>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7 opacity-0 group-hover:opacity-100 transition-opacity"
              >
                <MoreHorizontal className="w-4 h-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56 p-1">
              <DropdownMenuLabel className="text-[10px] uppercase text-muted-foreground px-2">
                Actions
              </DropdownMenuLabel>
              <DropdownMenuItem
                onClick={() => {
                  if (confirm("Confirm: Resolve this ticket?"))
                    handleBatchUpdate("resolved");
                }}
              >
                <CheckCircle2 className="w-4 h-4 mr-2 text-green-500" /> Resolve
                Issue
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => handleBatchUpdate("in_progress")}>
                <Clock className="w-4 h-4 mr-2 text-yellow-500" /> Mark In Progress
              </DropdownMenuItem>

              <DropdownMenuSeparator />

              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <div className="flex items-center px-2 py-1.5 text-sm cursor-pointer hover:bg-accent hover:text-accent-foreground rounded-sm transition-colors">
                    <UserPlus className="w-4 h-4 mr-2 text-blue-500" /> Assign
                    Owner...
                  </div>
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  side="right"
                  className="max-h-80 overflow-y-auto w-64 p-0 shadow-xl border-2"
                >
                  <div className="p-2 border-b sticky top-0 bg-popover z-10">
                    <div className="relative">
                      <Search className="absolute left-2 top-2 h-3 w-3 text-muted-foreground" />
                      <Input
                        placeholder="Search staff..."
                        className="h-8 pl-8 text-xs bg-muted/40"
                        autoFocus
                        onKeyDown={(e) => e.stopPropagation()}
                        onChange={(e) => setUserSearch(e.target.value)}
                      />
                    </div>
                  </div>
                  <div className="py-1">
                    {users
                      .filter((u: any) => {
                        const name = (u.name || u.email || "").toLowerCase();
                        return name.includes(userSearch.toLowerCase());
                      })
                      .map((u: any) => (
                        <DropdownMenuItem
                          key={u.id}
                          onClick={() => {
                            if (
                              confirm(
                                `Assign to ${u.name || u.email.split("@")[0]}?`,
                              )
                            ) {
                              handleBatchUpdate(undefined, u.id);
                            }
                          }}
                          className="px-3 py-2 cursor-pointer"
                        >
                          <div className="flex items-center gap-2">
                            <div className="w-5 h-5 rounded-full bg-primary/10 text-primary text-[9px] flex items-center justify-center font-bold uppercase">
                              {(u.name || "U")[0]}
                            </div>
                            <span className="text-xs">
                              {u.name || u.email?.split("@")[0]}
                            </span>
                          </div>
                        </DropdownMenuItem>
                      ))}
                  </div>
                </DropdownMenuContent>
              </DropdownMenu>

              <DropdownMenuSeparator />
              <DropdownMenuItem
                className="text-red-500"
                onClick={() => {
                  if (confirm("Permanently close this alert?"))
                    handleBatchUpdate("closed");
                }}
              >
                <AlertTriangle className="w-4 h-4 mr-2" /> Close Alert
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </TableCell>

        {/* Logs Column */}
        <TableCell className="text-center">
          <Dialog>
            <DialogTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className={cn(
                  "h-7 w-7 transition-colors",
                  issue.remarks
                    ? "text-primary hover:bg-primary/10"
                    : "text-muted-foreground/30 hover:text-muted-foreground",
                )}
              >
                <History className="w-4 h-4" />
              </Button>
            </DialogTrigger>
            <DialogContent className="max-w-lg">
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2 font-black uppercase text-sm tracking-widest">
                  <History className="w-5 h-5 text-primary" />
                  Activity History
                </DialogTitle>
              </DialogHeader>
              <div className="max-h-[60vh] overflow-y-auto mt-6 pr-2 custom-scrollbar">
                {issue.remarks ? (
                  <div className="space-y-6 pb-6">
                    {issue.remarks
                      .split("\n")
                      .filter(Boolean)
                      .map((log: string, idx: number) => {
                        // Standard format: [YYYY-MM-DD...] Content (by User)
                        // System format: [YYYY-MM-DD...] System: ...
                        const match = log.match(/^\[(.*?)\]\s*(.*)$/);
                        const timestamp = match ? match[1] : "Manual Update";
                        const content = match ? match[2] : log;

                        return (
                          <div
                            key={idx}
                            className="relative pl-6 pb-6 border-l-2 border-muted last:border-0 last:pb-0"
                          >
                            <div className="absolute left-[-9px] top-0 w-4 h-4 rounded-full bg-background border-2 border-primary" />
                            <div className="flex flex-col gap-1.5">
                              <span className="text-[10px] font-black text-muted-foreground uppercase opacity-60 tracking-wider font-mono">
                                {timestamp.includes("T")
                                  ? formatDistanceToNow(new Date(timestamp), {
                                      addSuffix: true,
                                    })
                                  : timestamp}
                              </span>
                              <p className="text-sm font-bold text-foreground/90 leading-relaxed">
                                {content}
                              </p>
                            </div>
                          </div>
                        );
                      })}
                  </div>
                ) : (
                  <div className="py-12 flex flex-col items-center justify-center text-muted-foreground gap-3">
                    <div className="p-3 bg-muted rounded-full">
                      <History className="w-8 h-8 opacity-20" />
                    </div>
                    <p className="text-sm font-medium">
                      No activity logs recorded yet.
                    </p>
                  </div>
                )}
              </div>
            </DialogContent>
          </Dialog>
        </TableCell>
      </TableRow>
    );
  },
);

IssueRow.displayName = "IssueRow";

export default function IssueList() {
  const queryClient = useQueryClient();
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [search, setSearch] = useState("");
  const [userSearch, setUserSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("unassigned");
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 10;

  // Reset selection and pending states when tab changes
  React.useEffect(() => {
    setSelectedIds([]);
    setPendingStatus(null);
    setPendingOwnerId(null);
    setCurrentPage(1);
  }, [statusFilter]);

  // Pending changes for bulk bar
  const [pendingStatus, setPendingStatus] = useState<string | null>(null);
  const [pendingOwnerId, setPendingOwnerId] = useState<number | null>(null);

  // --- Data Fetching ---
  const {
    data: issuesRes = [],
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ["issues", statusFilter],
    queryFn: () =>
      IssueService.getIssues({
        status: statusFilter === "all" ? undefined : statusFilter,
      }),
    placeholderData: (prev) => prev, // Smoother transitions
  });

  const { data: usersRes = [] } = useQuery({
    queryKey: ["users"],
    queryFn: () => UsersService.getAllUser(),
    staleTime: 1000 * 60 * 30, // 30 mins
  });

  const issues = (issuesRes as any) || [];
  const users = (usersRes as any) || [];

  const { data: statsRes } = useQuery({
    queryKey: ["issue-stats"],
    queryFn: () => IssueService.getStats(),
    refetchOnWindowFocus: false,
    staleTime: 30000,
  });

  const stats = (statsRes as any) || {};

  // --- Mutations ---
  const batchUpdateMutation = useMutation({
    mutationFn: (data: any) => IssueService.batchUpdate(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["issues"] });
      queryClient.invalidateQueries({ queryKey: ["issue-stats"] });
      toast.success("Updated Successfully");
      setSelectedIds([]);
      setPendingStatus(null);
      setPendingOwnerId(null);
    },
    onError: (err: any) =>
      toast.error("Update Failed", { description: err.message }),
  });

  // --- Memoized Filtering ---
  const filteredIssues = useMemo(() => {
    if (!Array.isArray(issues)) return [];
    if (!search) return issues;
    const s = search.toLowerCase();
    return issues.filter(
      (i: any) =>
        (i.id?.toString() || "").includes(s) ||
        (i.reference_id || "").toLowerCase().includes(s) ||
        (i.description || "").toLowerCase().includes(s) ||
        (i.issue_type || "").toLowerCase().includes(s),
    );
  }, [issues, search]);

  const totalPages = Math.ceil(filteredIssues.length / pageSize);
  const paginatedIssues = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredIssues.slice(start, start + pageSize);
  }, [filteredIssues, currentPage]);

  const toggleSelectAll = () => {
    const currentIds = paginatedIssues.map((i: any) => i.id);
    const allSelected = currentIds.every((id) => selectedIds.includes(id));
    if (allSelected) {
      setSelectedIds((prev) => prev.filter((id) => !currentIds.includes(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...currentIds])));
    }
  };

  const toggleSelect = (id: number) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id],
    );
  };

  const handleBatchUpdate = (status?: string, ownerId?: number) => {
    const ids = selectedIds.length > 0 ? selectedIds : [];
    if (ids.length === 0) return;
    batchUpdateMutation.mutate({ issue_ids: ids, status, owner_id: ownerId });
  };

  if (isError)
    return (
      <div className="p-12 text-center text-red-500 font-bold">
        Error loading dashboard.
      </div>
    );

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-primary/10 rounded-lg">
            <AlertCircle className="w-6 h-6 text-primary" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Active Issues</h1>
            <p className="text-sm text-muted-foreground">
              Manage system-wide alerts & product issues
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <RaiseIssueDialog />
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              refetch();
              queryClient.invalidateQueries({ queryKey: ["issue-stats"] });
            }}
            disabled={isLoading}
          >
            <RefreshCw
              className={cn("w-4 h-4 mr-2", isLoading && "animate-spin")}
            />
            Refresh
          </Button>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row items-center gap-4 bg-card p-4 rounded-xl border shadow-sm sticky top-[72px] z-30 backdrop-blur-md">
        <div className="relative flex-1 w-full">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            placeholder="Search by SKU, Type or Description..."
            className="pl-9 bg-background/50"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <div className="flex bg-muted/50 p-1 rounded-xl border-2 gap-1 overflow-x-auto">
          {[
            { id: "unassigned", label: "Not Assigned", count: stats.unassigned },
            { id: "open", label: "Assigned", count: stats.open },
            { id: "in_progress", label: "In Progress", count: stats.in_progress },
            { id: "resolved", label: "Resolved", count: stats.resolved },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setStatusFilter(tab.id)}
              className={cn(
                "px-3 py-1.5 text-xs font-bold rounded-lg transition-all flex items-center gap-2 whitespace-nowrap border-2",
                statusFilter === tab.id
                  ? "bg-primary/10 text-primary border-primary/30 shadow-sm"
                  : "text-muted-foreground hover:text-foreground hover:bg-muted border-transparent",
              )}
            >
              <span>{tab.label}</span>
              {tab.count !== undefined && (
                <span
                  className={cn(
                    "px-1.5 py-0.5 rounded-md text-[10px] font-mono font-black",
                    statusFilter === tab.id
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted-foreground/10 text-muted-foreground",
                  )}
                >
                  {tab.count}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>

      {selectedIds.length > 0 && (
        <div className="fixed bottom-8 left-1/2 -translate-x-1/2 z-50 animate-in slide-in-from-bottom-10 w-full max-w-fit px-4">
          <div className="bg-card text-card-foreground px-6 py-3 rounded-2xl shadow-[0_20px_50px_rgba(0,0,0,0.3)] flex items-center gap-6 border border-border/50 backdrop-blur-xl ring-1 ring-primary/10">
            <div className="flex flex-col border-r pr-6 border-muted">
              <span className="text-[10px] font-black uppercase text-muted-foreground leading-tight tracking-[0.1em]">
                Selected Items
              </span>
              <span className="text-xl font-black leading-tight text-primary drop-shadow-sm">
                {selectedIds.length}
              </span>
            </div>

            <div className="flex items-center gap-3">
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="outline"
                    size="sm"
                    className={cn(
                      "h-9 text-[11px] font-black border-2 transition-all",
                      pendingStatus
                        ? "border-yellow-500/50 bg-yellow-500/5 text-yellow-600 dark:text-yellow-400"
                        : "border-muted text-muted-foreground",
                    )}
                  >
                    {pendingStatus
                      ? `STATUS: ${pendingStatus.replace("_", " ").toUpperCase()}`
                      : "STATUS"}
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent className="w-48 shadow-xl">
                  <DropdownMenuLabel className="text-[10px] uppercase text-muted-foreground">
                    Change Status To
                  </DropdownMenuLabel>
                  {["open", "in_progress", "resolved"].map((s) => (
                    <DropdownMenuItem
                      key={s}
                      onClick={() => setPendingStatus(s)}
                      className="capitalize font-bold"
                    >
                      {s.replace("_", " ")}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>

              {/* Only show Assign option if we are NOT in the 'Assigned' tab */}
              {statusFilter !== "open" &&
                statusFilter !== "resolved" &&
                statusFilter !== "in_progress" && (
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        variant="outline"
                        size="sm"
                        className={cn(
                          "h-9 text-[11px] font-black border-2 transition-all",
                          pendingOwnerId
                            ? "border-blue-500/50 bg-blue-500/5 text-blue-600 dark:text-blue-400"
                            : "border-muted text-muted-foreground",
                        )}
                      >
                        {pendingOwnerId
                          ? `OWNER: ${(
                              users.find(
                                (u: any) => Number(u.id) === Number(pendingOwnerId),
                              )?.name ||
                              users
                                .find(
                                  (u: any) =>
                                    Number(u.id) === Number(pendingOwnerId),
                                )
                                ?.email?.split("@")[0] ||
                              "STAF"
                            ).toUpperCase()}`
                          : "ASSIGN TO"}
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent className="max-h-64 overflow-y-auto w-64 p-0 shadow-2xl border-2">
                      <div className="p-2 border-b sticky top-0 bg-popover z-10">
                        <div className="relative">
                          <Search className="absolute left-2.5 top-2.5 h-3 w-3 text-muted-foreground" />
                          <Input
                            placeholder="Search team member..."
                            className="h-8 pl-8 text-xs bg-muted/20 border-none outline-none focus-visible:ring-1"
                            value={userSearch}
                            onChange={(e) => setUserSearch(e.target.value)}
                            onKeyDown={(e) => e.stopPropagation()}
                          />
                        </div>
                      </div>
                      <div className="py-1">
                        {users
                          .filter((u: any) => {
                            const searchStr = (
                              u.name ||
                              u.email ||
                              ""
                            ).toLowerCase();
                            return searchStr.includes(userSearch.toLowerCase());
                          })
                          .map((u: any) => (
                            <DropdownMenuItem
                              key={u.id}
                              onClick={() => setPendingOwnerId(u.id)}
                              className="px-3 py-2 cursor-pointer transition-colors"
                            >
                              <div className="flex items-center gap-3">
                                <div className="w-5 h-5 rounded-full bg-primary/10 text-primary text-[8px] flex items-center justify-center font-black ring-1 ring-primary/20">
                                  {(u.name || u.email || "S")[0].toUpperCase()}
                                </div>
                                <span className="text-[11px] font-bold">
                                  {u.name || u.email?.split("@")[0]}
                                </span>
                              </div>
                            </DropdownMenuItem>
                          ))}
                      </div>
                    </DropdownMenuContent>
                  </DropdownMenu>
                )}

              <div className="w-px h-6 bg-muted mx-1" />

              <Button
                variant="default"
                size="sm"
                disabled={
                  (!pendingStatus && !pendingOwnerId) ||
                  batchUpdateMutation.isPending
                }
                className="h-9 px-6 font-black text-[11px] shadow-lg shadow-green-500/30 bg-green-600 hover:bg-green-700 text-white border-b-2 border-green-800 transition-all active:scale-95 flex items-center gap-2"
                onClick={() =>
                  handleBatchUpdate(
                    pendingStatus || undefined,
                    pendingOwnerId || undefined,
                  )
                }
              >
                {batchUpdateMutation.isPending ? (
                  <>
                    <RefreshCw className="w-3 h-3 animate-spin" />
                    SAVING...
                  </>
                ) : (
                  "SAVE CHANGES"
                )}
              </Button>

              <Button
                variant="ghost"
                size="sm"
                disabled={batchUpdateMutation.isPending}
                onClick={() => {
                  setSelectedIds([]);
                  setPendingStatus(null);
                  setPendingOwnerId(null);
                }}
                className="h-9 text-[11px] font-bold text-muted-foreground hover:text-foreground hover:bg-muted"
              >
                CANCEL
              </Button>
            </div>
          </div>
        </div>
      )}

      <div className="bg-card rounded-xl border shadow-sm overflow-x-auto">
        <Table className="min-w-[1400px]">
          <TableHeader className="bg-muted/50">
            <TableRow>
              <TableHead className="w-12 text-center">
                <Checkbox
                  checked={
                    paginatedIssues.length > 0 &&
                    paginatedIssues.every((i) => selectedIds.includes(i.id))
                  }
                  onCheckedChange={toggleSelectAll}
                />
              </TableHead>
              <TableHead className="w-16">ID</TableHead>
              <TableHead className="w-40">Type / ID</TableHead>
              <TableHead>Description</TableHead>
              <TableHead className="w-32">Reported By</TableHead>
              <TableHead className="w-32">Assigned To</TableHead>
              <TableHead className="w-16 text-center">Reps</TableHead>
              <TableHead className="w-28">Status</TableHead>
              <TableHead className="w-24">Priority</TableHead>
              <TableHead className="text-right w-28">Raised</TableHead>
              <TableHead className="text-right w-36">Last Activity</TableHead>
              <TableHead className="w-10">Actions</TableHead>
              <TableHead className="w-10 text-center">Logs</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              Array.from({ length: pageSize }).map((_, i) => (
                <TableRow key={i}>
                  {Array.from({ length: 12 }).map((_, j) => (
                    <TableCell key={j}>
                      <div className="h-6 bg-muted animate-pulse rounded" />
                    </TableCell>
                  ))}
                </TableRow>
              ))
            ) : paginatedIssues.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={12}
                  className="h-40 text-center text-muted-foreground font-medium"
                >
                  No results found.
                </TableCell>
              </TableRow>
            ) : (
              paginatedIssues.map((issue: any, index: number) => (
                <IssueRow
                  key={issue.id || `issue-${index}`}
                  issue={issue}
                  isSelected={selectedIds.includes(issue.id)}
                  toggleSelect={toggleSelect}
                  handleBatchUpdate={(s: any, o?: number) => {
                    batchUpdateMutation.mutate({
                      issue_ids: [issue.id],
                      status: s,
                      owner_id: o,
                    });
                  }}
                  users={users}
                  userSearch={userSearch}
                  setUserSearch={setUserSearch}
                />
              ))
            )}
          </TableBody>
        </Table>
      </div>

      {/* Pagination Controls */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between bg-card p-4 rounded-xl border shadow-sm">
          <div className="text-[11px] font-bold text-muted-foreground uppercase opacity-70">
            Showing {(currentPage - 1) * pageSize + 1} to{" "}
            {Math.min(currentPage * pageSize, filteredIssues.length)} of{" "}
            {filteredIssues.length} tickets
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={currentPage === 1}
              onClick={() => setCurrentPage((p) => p - 1)}
              className="h-8 px-2 font-bold text-xs"
            >
              <ChevronLeft className="w-4 h-4 mr-1" /> Prev
            </Button>
            <div className="flex items-center gap-1">
              {Array.from({ length: Math.min(totalPages, 5) }, (_, i) => {
                // Simple windowing: show current, 2 before, 2 after (constrained)
                let pageNum = i + 1;
                if (totalPages > 5) {
                  if (currentPage > 3) {
                    pageNum = currentPage - 2 + i;
                    if (pageNum + (4 - i) > totalPages)
                      pageNum = totalPages - 4 + i;
                  }
                }
                if (pageNum > totalPages) return null;

                return (
                  <button
                    key={pageNum}
                    onClick={() => setCurrentPage(pageNum)}
                    className={cn(
                      "w-8 h-8 rounded-lg text-xs font-bold transition-all border",
                      currentPage === pageNum
                        ? "bg-primary text-primary-foreground border-primary shadow-sm"
                        : "hover:bg-muted border-transparent text-muted-foreground",
                    )}
                  >
                    {pageNum}
                  </button>
                );
              })}
              {totalPages > 5 && currentPage < totalPages - 2 && (
                <span className="text-muted-foreground px-1">...</span>
              )}
            </div>
            <Button
              variant="outline"
              size="sm"
              disabled={currentPage === totalPages}
              onClick={() => setCurrentPage((p) => p + 1)}
              className="h-8 px-2 font-bold text-xs"
            >
              Next <ChevronRight className="w-4 h-4 ml-1" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
