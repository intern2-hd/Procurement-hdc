"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Plus,
  RefreshCcw,
  FolderPlus,
  Eye,
  Calendar,
  Layers,
  User as UserIcon,
  List,
  CalendarDays,
} from "lucide-react";
import { withAuth } from "@/components/auth/withAuth";
import useSearchStore from "@/stores/searchStore";
import {
  NpdProjectServices,
  NpdProject,
} from "@/middleware/services/product-master/NpdProjectServices";
import { formatDateGlobal } from "@/components/ui/GlobalDateFormat";
import { NpdProjectsCalendarView } from "@/components/NpdProjectsCalendarView";

function getStatusBadgeClass(status: string) {
  switch (status?.toLowerCase()) {
    case "completed":
      return "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-400 dark:border-emerald-800";
    case "in progress":
    case "in-progress":
      return "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-400 dark:border-blue-800";
    case "on hold":
    case "on-hold":
      return "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-400 dark:border-amber-800";
    case "cancelled":
    case "rejected":
      return "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-400 dark:border-rose-800";
    case "pending":
    default:
      return "bg-yellow-50 text-yellow-700 border-yellow-200 dark:bg-yellow-950/40 dark:text-yellow-400 dark:border-yellow-800";
  }
}

function NPDProjectsPage() {
  const router = useRouter();
  const searchTerm = useSearchStore((state) => state.searchTerm);
  const [viewMode, setViewMode] = useState<"list" | "calendar">("list");

  const {
    data: projects = [],
    isLoading: loading,
    refetch,
    isError,
  } = useQuery<NpdProject[]>({
    queryKey: ["npd-projects"],
    queryFn: () => NpdProjectServices.getAllNpdProjects(),
    staleTime: 1000 * 60 * 2, // 2 min cache
  });

  if (isError) {
    toast.error("Failed to fetch NPD Projects");
  }

  const filteredProjects = projects.filter((p) => {
    const term = searchTerm.trim().toLowerCase();
    if (!term) return true;
    return (
      p.project_name.toLowerCase().includes(term) ||
      (p.owner_name && p.owner_name.toLowerCase().includes(term)) ||
      (p.owner_email && p.owner_email.toLowerCase().includes(term)) ||
      (p.remarks && p.remarks.toLowerCase().includes(term)) ||
      (p.status && p.status.toLowerCase().includes(term)) ||
      String(p.id).includes(term)
    );
  });

  return (
    <div className="flex min-h-screen flex-col">
      <main className="container flex-1 py-8 space-y-6">
        {/* Header */}
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">NPD Projects</h1>
            <p className="text-sm text-muted-foreground">
              New Product Development Project Management & Sample Tracking
            </p>
          </div>
          <div className="flex items-center gap-2.5 flex-wrap">
            {/* View Switcher on the left of Refresh button (icons only) */}
            <div className="flex items-center rounded-lg border bg-muted/60 p-0.5">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => setViewMode("list")}
                className={`h-8 w-8 rounded-md transition-all ${
                  viewMode === "list"
                    ? "bg-background text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                }`}
                title="List View"
              >
                <List className="h-4 w-4" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => setViewMode("calendar")}
                className={`h-8 w-8 rounded-md transition-all ${
                  viewMode === "calendar"
                    ? "bg-background text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                }`}
                title="Calendar View"
              >
                <CalendarDays className="h-4 w-4" />
              </Button>
            </div>

            <Button
              variant="outline"
              size="icon"
              onClick={() => refetch()}
              title="Refresh Data"
            >
              <RefreshCcw className="h-4 w-4" />
            </Button>
            <Button
              onClick={() => router.push("/product-master/npd-projects/create")}
              className="flex items-center gap-2"
            >
              <Plus className="h-4 w-4" />
              Create Project
            </Button>
          </div>
        </div>

        {/* Content View (Loading / Empty / Calendar / List) */}
        {loading ? (
          <div className="space-y-3">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
          </div>
        ) : filteredProjects.length === 0 ? (
          <div className="min-h-[350px] rounded-lg border border-dashed border-border p-12 flex flex-col items-center justify-center text-center text-muted-foreground">
            <FolderPlus className="h-12 w-12 text-muted-foreground/50 mb-3" />
            <h3 className="text-lg font-semibold mb-1">No NPD Projects Yet</h3>
            <p className="text-sm mb-4">
              Click &quot;Create Project&quot; to add your first NPD project.
            </p>
            <Button
              onClick={() => router.push("/product-master/npd-projects/create")}
              variant="outline"
              size="sm"
            >
              <Plus className="h-4 w-4 mr-1.5" /> Create Project
            </Button>
          </div>
        ) : viewMode === "calendar" ? (
          /* Calendar View */
          <NpdProjectsCalendarView projects={filteredProjects} />
        ) : (
          /* List Table View */
          <div className="rounded-xl border bg-card shadow-sm overflow-hidden">
            <div className="p-4 border-b bg-muted/40 font-semibold text-base flex items-center justify-between">
              <span>Projects ({filteredProjects.length})</span>
            </div>
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-[80px] text-center">Actions</TableHead>
                    <TableHead className="w-[80px]">ID</TableHead>
                    <TableHead>Project Name</TableHead>
                    <TableHead>Owner</TableHead>
                    <TableHead className="text-center">Total SKUs</TableHead>
                    <TableHead>Start Date</TableHead>
                    <TableHead>Deadline</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Remarks</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredProjects.map((p) => (
                    <TableRow
                      key={p.id}
                      onClick={() =>
                        router.push(`/product-master/npd-projects/${p.id}`)
                      }
                      className="cursor-pointer hover:bg-muted/50 transition-colors"
                    >
                      <TableCell
                        className="text-center"
                        onClick={(e) => {
                          e.stopPropagation();
                          router.push(`/product-master/npd-projects/${p.id}`);
                        }}
                      >
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-blue-600 hover:text-blue-700 hover:bg-blue-50 dark:hover:bg-blue-950/50"
                          title="View Project Details"
                        >
                          <Eye className="h-4 w-4" />
                        </Button>
                      </TableCell>
                      <TableCell className="font-mono font-bold text-xs text-muted-foreground">
                        #{p.id}
                      </TableCell>
                      <TableCell className="font-bold text-foreground">
                        {p.project_name}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <div className="w-6 h-6 rounded-full bg-blue-50 dark:bg-blue-900/30 flex items-center justify-center text-blue-600 dark:text-blue-400 border border-blue-100 dark:border-blue-800">
                            <UserIcon size={12} />
                          </div>
                          <div className="flex flex-col">
                            <span className="text-xs font-semibold">
                              {p.owner_name || `User #${p.owner_id}`}
                            </span>
                            {p.owner_email && (
                              <span className="text-[10px] text-muted-foreground">
                                {p.owner_email}
                              </span>
                            )}
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="text-center">
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-purple-50 text-purple-700 dark:bg-purple-950/40 dark:text-purple-300 border border-purple-200 dark:border-purple-800">
                          <Layers className="h-3 w-3" />
                          {p.sku_count ?? 0}
                        </span>
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {p.start_date ? formatDateGlobal(p.start_date) : "-"}
                      </TableCell>
                      <TableCell>
                        <div className="space-y-1">
                          {p.deadline && (
                            <div className="flex items-center gap-1 text-xs font-medium text-foreground">
                              <Calendar size={12} className="text-muted-foreground" />
                              <span>{formatDateGlobal(p.deadline)}</span>
                            </div>
                          )}
                          {p.revised_deadline && (
                            <div className="flex items-center gap-1 text-[11px] font-bold text-purple-600 dark:text-purple-400">
                              <Calendar size={12} />
                              <span>Revised: {formatDateGlobal(p.revised_deadline)}</span>
                            </div>
                          )}
                          {!p.deadline && !p.revised_deadline && (
                            <span className="text-xs text-muted-foreground">-</span>
                          )}
                        </div>
                      </TableCell>
                      <TableCell>
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${getStatusBadgeClass(
                            p.status
                          )}`}
                        >
                          {p.status || "Pending"}
                        </span>
                      </TableCell>
                      <TableCell
                        className="max-w-[200px] truncate text-xs text-muted-foreground"
                        title={p.remarks || ""}
                      >
                        {p.remarks || "-"}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

export default withAuth(NPDProjectsPage, [1, 2, 3, 4, 5, 7, 8, 10]);
