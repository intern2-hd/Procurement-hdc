"use client";

import React, { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { withAuth } from "@/components/auth/withAuth";
import {
  Plus,
  Receipt,
  FileText,
  Calendar,
  ExternalLink,
  Trash2,
  RefreshCw,
  Loader2,
  Layers,
  LayoutGrid,
  List,
  Pencil,
  ChevronRight,
  ChevronDown,
  CornerDownRight,
  CheckCircle,
  CheckCheck,
} from "lucide-react";
import { AddExpenseDialog, ExpenseFormData } from "@/components/procurement/AddExpenseDialog";
import { ViewExpenseClaimDialog } from "@/components/procurement/ViewExpenseClaimDialog";
import {
  PorterService,
  PorterExpense,
} from "@/middleware/services/procurement/PorterService";
import { format } from "date-fns";
import { toast } from "sonner";
import { Skeleton } from "@/components/ui/skeleton";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import useStore from "@/stores/authStore";

const APPROVER_ROLES = [7, 8, 133, 270];

const PorterTrackerPage = () => {
  const user = useStore((state) => state.user);
  const userRole = user?.role;
  const canApprove = userRole !== undefined && APPROVER_ROLES.includes(Number(userRole));

  const [isAddExpenseOpen, setIsAddExpenseOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<PorterExpense | null>(null);
  const [viewingClaimExpense, setViewingClaimExpense] = useState<PorterExpense | null>(null);
  const [previewReceipt, setPreviewReceipt] = useState<{ url: string; id: number } | null>(null);
  const [expenses, setExpenses] = useState<PorterExpense[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isProcessingId, setIsProcessingId] = useState<number | null>(null);
  const [isBulkProcessing, setIsBulkProcessing] = useState(false);
  const [activeStatus, setActiveStatus] = useState<"New" | "Approved" | "Closed">("New");
  const [viewMode, setViewMode] = useState<"grid" | "list">("list");
  const [expandedParentIds, setExpandedParentIds] = useState<Set<number>>(new Set());

  const fetchExpenses = async () => {
    setIsLoading(true);
    try {
      const data = await PorterService.getAllExpenses();
      setExpenses(data || []);
    } catch (err) {
      console.error("Failed to load porter expenses:", err);
      toast.error("Failed to load porter expenses");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchExpenses();
  }, []);

  const toggleParentExpanded = (parentId: number) => {
    setExpandedParentIds((prev) => {
      const next = new Set(prev);
      if (next.has(parentId)) {
        next.delete(parentId);
      } else {
        next.add(parentId);
      }
      return next;
    });
  };

  const handleOpenAddModal = () => {
    setEditingExpense(null);
    setIsAddExpenseOpen(true);
  };

  const handleOpenEditModal = (expense: PorterExpense) => {
    if (expense.status !== "New") {
      toast.error(`Cannot edit an expense with '${expense.status}' status. Only 'New' expenses can be modified.`);
      return;
    }
    setEditingExpense(expense);
    setIsAddExpenseOpen(true);
  };

  const handleOpenClaimViewer = (expense: PorterExpense) => {
    setViewingClaimExpense(expense);
  };

  const handleExpenseSubmit = async (
    data: ExpenseFormData,
    actionType: "save" | "save_another"
  ): Promise<PorterExpense | void> => {
    try {
      const formData = new FormData();
      formData.append("title", data.title);
      if (data.date) {
        formData.append("exp_date", format(data.date, "yyyy-MM-dd"));
      }
      formData.append("amount", data.amount);
      if (data.comment) {
        formData.append("comment", data.comment);
      }
      if (data.receiptFile) {
        formData.append("receipt", data.receiptFile);
      }
      if (data.parent_id !== undefined && data.parent_id !== null) {
        formData.append("parent_id", String(data.parent_id));
      }

      if (data.id) {
        // Edit existing expense
        const res = await PorterService.editExpense(data.id, formData);
        toast.success("Expense updated successfully!");
        if (res?.data) {
          setExpenses((prev) =>
            prev.map((item) => (item.id === data.id ? res.data : item))
          );
          if (viewingClaimExpense?.id === data.id) {
            setViewingClaimExpense(res.data);
          }
          return res.data;
        } else {
          fetchExpenses();
        }
      } else {
        // Create new expense
        const res = await PorterService.createExpense(formData);
        toast.success(
          data.parent_id
            ? `Expense linked to #${data.parent_id} saved!`
            : "Expense saved successfully!"
        );

        if (res?.data) {
          setExpenses((prev) => [res.data, ...prev]);
          return res.data;
        } else {
          fetchExpenses();
        }
      }
    } catch (err: any) {
      console.error("Error saving expense:", err);
      toast.error(err?.message || "Failed to save expense");
      throw err;
    }
  };

  const handleApproveExpense = async (id: number) => {
    const prevExpenses = [...expenses];
    const prevViewing = viewingClaimExpense ? { ...viewingClaimExpense } : null;
    const nowIso = new Date().toISOString();
    const approverName = user?.name || user?.email || (user?.id ? `User #${user.id}` : "Approver");

    // 1. Instant Optimistic State Update: update expense & child items immediately
    setExpenses((prev) =>
      prev.map((item) =>
        item.id === id || item.parent_id === id
          ? {
              ...item,
              status: "Approved",
              approved_by: user?.id ?? item.approved_by,
              approved_by_name: approverName,
              approved_at: nowIso,
            }
          : item
      )
    );

    if (viewingClaimExpense?.id === id || viewingClaimExpense?.parent_id === id) {
      setViewingClaimExpense((prev) =>
        prev
          ? {
              ...prev,
              status: "Approved",
              approved_by: user?.id ?? prev.approved_by,
              approved_by_name: approverName,
              approved_at: nowIso,
            }
          : null
      );
    }

    // Immediately shift tab to "Approved"
    setActiveStatus("Approved");
    toast.success("Expense approved and shifted to Approved tab!");

    // 2. Network request in background with rollback on failure
    setIsProcessingId(id);
    try {
      await PorterService.updateStatus(id, "Approved");
    } catch (err: any) {
      console.error("Failed to approve expense on server:", err);
      // Revert state if backend request fails
      setExpenses(prevExpenses);
      if (prevViewing) setViewingClaimExpense(prevViewing);
      toast.error(err?.message || "Failed to approve expense on server. Changes reverted.");
    } finally {
      setIsProcessingId(null);
    }
  };

  const handleCloseExpense = async (id: number) => {
    const prevExpenses = [...expenses];
    const prevViewing = viewingClaimExpense ? { ...viewingClaimExpense } : null;
    const nowIso = new Date().toISOString();
    const closerName = user?.name || user?.email || (user?.id ? `User #${user.id}` : "User");

    // 1. Instant Optimistic State Update
    setExpenses((prev) =>
      prev.map((item) =>
        item.id === id || item.parent_id === id
          ? {
              ...item,
              status: "Closed",
              closed_by: user?.id ?? item.closed_by,
              closed_by_name: closerName,
              closed_at: nowIso,
            }
          : item
      )
    );

    if (viewingClaimExpense?.id === id || viewingClaimExpense?.parent_id === id) {
      setViewingClaimExpense((prev) =>
        prev
          ? {
              ...prev,
              status: "Closed",
              closed_by: user?.id ?? prev.closed_by,
              closed_by_name: closerName,
              closed_at: nowIso,
            }
          : null
      );
    }

    // Immediately shift tab to "Closed"
    setActiveStatus("Closed");
    toast.success("Expense marked as Closed and shifted to Closed tab!");

    // 2. Network request in background with rollback on failure
    setIsProcessingId(id);
    try {
      await PorterService.updateStatus(id, "Closed");
    } catch (err: any) {
      console.error("Failed to close expense on server:", err);
      setExpenses(prevExpenses);
      if (prevViewing) setViewingClaimExpense(prevViewing);
      toast.error(err?.message || "Failed to close expense on server. Changes reverted.");
    } finally {
      setIsProcessingId(null);
    }
  };

  const handleApproveAll = async () => {
    const newItems = expenses.filter((e) => (e.status || "New") === "New");
    if (newItems.length === 0) return;
    const count = newItems.length;

    const prevExpenses = [...expenses];
    const prevViewing = viewingClaimExpense ? { ...viewingClaimExpense } : null;
    const nowIso = new Date().toISOString();
    const approverName = user?.name || user?.email || (user?.id ? `User #${user.id}` : "Approver");
    const ids = newItems.map((e) => e.id);

    // 1. Instant Optimistic State Update
    setExpenses((prev) =>
      prev.map((item) =>
        (item.status || "New") === "New"
          ? {
              ...item,
              status: "Approved",
              approved_by: user?.id ?? item.approved_by,
              approved_by_name: approverName,
              approved_at: nowIso,
            }
          : item
      )
    );

    if (viewingClaimExpense && (viewingClaimExpense.status || "New") === "New") {
      setViewingClaimExpense((prev) =>
        prev
          ? {
              ...prev,
              status: "Approved",
              approved_by: user?.id ?? prev.approved_by,
              approved_by_name: approverName,
              approved_at: nowIso,
            }
          : null
      );
    }

    // Immediately shift tab to "Approved"
    setActiveStatus("Approved");
    toast.success(`Approved ${count} expense(s) and shifted to Approved tab!`);

    // 2. Network request in background with rollback on failure
    setIsBulkProcessing(true);
    try {
      await PorterService.bulkUpdateStatus(ids, "Approved");
    } catch (err: any) {
      console.error("Failed to approve all expenses:", err);
      setExpenses(prevExpenses);
      if (prevViewing) setViewingClaimExpense(prevViewing);
      toast.error(err?.message || "Failed to approve all expenses on server. Changes reverted.");
    } finally {
      setIsBulkProcessing(false);
    }
  };

  const handleCloseAll = async () => {
    const approvedItems = expenses.filter((e) => e.status === "Approved");
    if (approvedItems.length === 0) return;
    const count = approvedItems.length;

    const prevExpenses = [...expenses];
    const prevViewing = viewingClaimExpense ? { ...viewingClaimExpense } : null;
    const nowIso = new Date().toISOString();
    const closerName = user?.name || user?.email || (user?.id ? `User #${user.id}` : "User");
    const ids = approvedItems.map((e) => e.id);

    // 1. Instant Optimistic State Update
    setExpenses((prev) =>
      prev.map((item) =>
        item.status === "Approved"
          ? {
              ...item,
              status: "Closed",
              closed_by: user?.id ?? item.closed_by,
              closed_by_name: closerName,
              closed_at: nowIso,
            }
          : item
      )
    );

    if (viewingClaimExpense && viewingClaimExpense.status === "Approved") {
      setViewingClaimExpense((prev) =>
        prev
          ? {
              ...prev,
              status: "Closed",
              closed_by: user?.id ?? prev.closed_by,
              closed_by_name: closerName,
              closed_at: nowIso,
            }
          : null
      );
    }

    // Immediately shift tab to "Closed"
    setActiveStatus("Closed");
    toast.success(`Closed ${count} expense(s) and shifted to Closed tab!`);

    // 2. Network request in background with rollback on failure
    setIsBulkProcessing(true);
    try {
      await PorterService.bulkUpdateStatus(ids, "Closed");
    } catch (err: any) {
      console.error("Failed to close all expenses:", err);
      setExpenses(prevExpenses);
      if (prevViewing) setViewingClaimExpense(prevViewing);
      toast.error(err?.message || "Failed to close all expenses on server. Changes reverted.");
    } finally {
      setIsBulkProcessing(false);
    }
  };

  const handleDeleteExpense = async (id: number) => {
    if (!confirm("Are you sure you want to delete this expense and its receipts from Azure?")) {
      return;
    }

    setIsProcessingId(id);
    try {
      await PorterService.deleteExpense(id);
      setExpenses((prev) => prev.filter((item) => item.id !== id && item.parent_id !== id));
      if (viewingClaimExpense?.id === id || viewingClaimExpense?.parent_id === id) {
        setViewingClaimExpense(null);
      }
      toast.success("Expense deleted");
    } catch (err) {
      console.error("Failed to delete expense:", err);
      toast.error("Failed to delete expense");
    } finally {
      setIsProcessingId(null);
    }
  };

  // Top-level grouping:
  // An expense is top-level if it doesn't have a parent, or its parent isn't present.
  const parentOrStandaloneExpenses = expenses.filter((e) => {
    if (!e.parent_id) return true;
    return !expenses.some((p) => p.id === e.parent_id);
  });

  // Filter top-level items matching the active status
  const displayedTopLevelExpenses = parentOrStandaloneExpenses.filter((parent) => {
    const parentStatus = parent.status || "New";
    if (parentStatus === activeStatus) return true;
    const children = expenses.filter((c) => c.parent_id === parent.id);
    return children.some((c) => (c.status || "New") === activeStatus);
  });

  const newExpensesCount = expenses.filter((e) => (e.status || "New") === "New").length;
  const approvedExpensesCount = expenses.filter((e) => e.status === "Approved").length;
  const closedExpensesCount = expenses.filter((e) => e.status === "Closed").length;

  const totalAmount = expenses.reduce(
    (acc, curr) => acc + (Number(curr.amount) || 0),
    0
  );

  return (
    <div className="p-8 space-y-8 min-h-screen bg-slate-50/50 dark:bg-slate-950/50 text-slate-900 dark:text-slate-50">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Porter Tracker</h1>
          <p className="text-muted-foreground text-sm mt-1">
            Track and manage porter tasks, approval claims, and Azure-backed receipts.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {/* View Mode Toggle */}
          <div className="flex items-center rounded-lg border border-border bg-card p-0.5">
            <Button
              variant={viewMode === "list" ? "secondary" : "ghost"}
              size="icon"
              onClick={() => setViewMode("list")}
              className="h-8 w-8"
              title="List View"
            >
              <List className="h-4 w-4" />
            </Button>
            <Button
              variant={viewMode === "grid" ? "secondary" : "ghost"}
              size="icon"
              onClick={() => setViewMode("grid")}
              className="h-8 w-8"
              title="Grid View"
            >
              <LayoutGrid className="h-4 w-4" />
            </Button>
          </div>

          <Button
            variant="outline"
            size="icon"
            onClick={fetchExpenses}
            disabled={isLoading}
            title="Refresh"
            className="h-9 w-9"
          >
            <RefreshCw className={`h-4 w-4 ${isLoading ? "animate-spin" : ""}`} />
          </Button>

          {/* Bulk Approve All Button (when on New tab and user has approver role) */}
          {canApprove && activeStatus === "New" && newExpensesCount > 0 && (
            <Button
              onClick={handleApproveAll}
              disabled={isBulkProcessing || isLoading}
              className="bg-emerald-600 hover:bg-emerald-700 text-white flex items-center gap-1.5 text-xs h-9 px-3.5 shadow-sm font-medium"
            >
              {isBulkProcessing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <CheckCircle className="h-3.5 w-3.5" />
              )}
              Approve All ({newExpensesCount})
            </Button>
          )}

          {/* Bulk Close All Button (when on Approved tab and user has approver role) */}
          {canApprove && activeStatus === "Approved" && approvedExpensesCount > 0 && (
            <Button
              onClick={handleCloseAll}
              disabled={isBulkProcessing || isLoading}
              className="bg-slate-800 hover:bg-slate-900 text-white flex items-center gap-1.5 text-xs h-9 px-3.5 shadow-sm font-medium"
            >
              {isBulkProcessing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <CheckCheck className="h-3.5 w-3.5" />
              )}
              Close All ({approvedExpensesCount})
            </Button>
          )}

          <Button onClick={handleOpenAddModal} className="flex items-center gap-2">
            <Plus className="h-4 w-4" />
            Add New Expense
          </Button>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
        <Card className="border border-border/80 shadow-sm bg-card">
          <CardHeader className="flex flex-row items-center justify-between pb-2 space-y-0">
            <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Total Expenses
            </CardTitle>
            <Layers className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold tracking-tight">{expenses.length}</div>
            <p className="text-xs text-muted-foreground mt-1">Recorded expense claims</p>
          </CardContent>
        </Card>

        <Card className="border border-border/80 shadow-sm bg-card">
          <CardHeader className="flex flex-row items-center justify-between pb-2 space-y-0">
            <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Total Amount
            </CardTitle>
            <Receipt className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold tracking-tight">
              ₹{totalAmount.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
            </div>
            <p className="text-xs text-muted-foreground mt-1">Cumulative spend</p>
          </CardContent>
        </Card>
      </div>

      {/* Status Filter Tabs */}
      <div className="flex items-center justify-between border-b border-border pb-3">
        <Tabs
          value={activeStatus}
          onValueChange={(val) => setActiveStatus(val as "New" | "Approved" | "Closed")}
        >
          <TabsList className="h-9">
            <TabsTrigger value="New" className="text-xs px-3">
              New ({newExpensesCount})
            </TabsTrigger>
            <TabsTrigger value="Approved" className="text-xs px-3">
              Approved ({approvedExpensesCount})
            </TabsTrigger>
            <TabsTrigger value="Closed" className="text-xs px-3">
              Closed ({closedExpensesCount})
            </TabsTrigger>
          </TabsList>
        </Tabs>

        <span className="text-xs text-muted-foreground hidden sm:inline">
          Showing {displayedTopLevelExpenses.length} claim(s) in {activeStatus.toLowerCase()}
        </span>
      </div>

      {/* Expense List / Cards View */}
      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          <Skeleton className="h-40 w-full rounded-xl" />
          <Skeleton className="h-40 w-full rounded-xl" />
          <Skeleton className="h-40 w-full rounded-xl" />
        </div>
      ) : displayedTopLevelExpenses.length === 0 ? (
        <div className="flex flex-col items-center justify-center min-h-[260px] rounded-xl border border-dashed border-border p-8 text-center bg-card">
          <div className="h-10 w-10 rounded-full bg-muted flex items-center justify-center mb-3">
            <Receipt className="h-5 w-5 text-muted-foreground" />
          </div>
          <h3 className="text-base font-semibold">No {activeStatus.toLowerCase()} expenses</h3>
          <p className="text-xs text-muted-foreground max-w-sm mt-1 mb-4">
            {activeStatus === "New"
              ? 'Click on "Add New Expense" above to create an expense.'
              : `There are currently no expenses in the ${activeStatus.toLowerCase()} status.`}
          </p>
          {activeStatus === "New" && (
            <Button onClick={handleOpenAddModal} className="flex items-center gap-2" size="sm">
              <Plus className="h-4 w-4" />
              Add New Expense
            </Button>
          )}
        </div>
      ) : viewMode === "grid" ? (
        /* GRID VIEW */
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {displayedTopLevelExpenses.map((expense) => {
            const children = expenses.filter((e) => e.parent_id === expense.id);
            const isExpanded = expandedParentIds.has(expense.id);
            const isNew = (expense.status || "New") === "New";
            const totalClaimAmount =
              Number(expense.amount) +
              children.reduce((acc, c) => acc + (Number(c.amount) || 0), 0);

            return (
              <div
                key={expense.id}
                className="p-5 rounded-xl border border-border bg-card shadow-sm space-y-3 hover:border-muted-foreground/30 transition-colors relative flex flex-col justify-between"
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      {/* Clickable ID and Title */}
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <button
                          type="button"
                          onClick={() => handleOpenClaimViewer(expense)}
                          className="font-mono text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer bg-indigo-50 dark:bg-indigo-950/60 px-1.5 py-0.5 rounded border border-indigo-200 dark:border-indigo-800"
                          title="Click to view details"
                        >
                          #{expense.id}
                        </button>
                        <h4
                          onClick={() => handleOpenClaimViewer(expense)}
                          className="font-semibold text-base text-foreground hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer transition-colors"
                        >
                          {expense.title}
                        </h4>
                      </div>
                      <p className="text-xs text-muted-foreground flex items-center gap-1.5 mt-1">
                        <Calendar className="h-3 w-3 text-muted-foreground" />
                        {expense.exp_date
                          ? format(new Date(expense.exp_date), "dd MMM yyyy")
                          : "N/A"}
                      </p>
                    </div>
                    <div className="text-right">
                      <span className="text-sm font-semibold text-foreground whitespace-nowrap bg-muted px-2 py-0.5 rounded border border-border">
                        ₹{Number(expense.amount).toLocaleString("en-IN", {
                          minimumFractionDigits: 2,
                        })}
                      </span>
                      {children.length > 0 && (
                        <p className="text-[10px] text-muted-foreground font-mono mt-0.5">
                          Total: ₹{totalClaimAmount.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                        </p>
                      )}
                    </div>
                  </div>

                  {expense.comment && (
                    <p className="text-xs text-muted-foreground line-clamp-3 bg-muted/40 p-2 rounded border border-border/40">
                      {expense.comment}
                    </p>
                  )}

                  {/* Expandable Child Expenses in Grid Card */}
                  {children.length > 0 && (
                    <div className="pt-1">
                      <button
                        type="button"
                        onClick={() => toggleParentExpanded(expense.id)}
                        className="w-full flex items-center justify-between text-xs text-muted-foreground hover:text-foreground font-medium py-1 px-2 rounded bg-muted/40 border border-border/60 transition-colors cursor-pointer"
                      >
                        <span className="flex items-center gap-1">
                          <Layers className="h-3.5 w-3.5 text-indigo-500" />
                          {children.length} additional expense{children.length > 1 ? "s" : ""}
                        </span>
                        {isExpanded ? (
                          <ChevronDown className="h-3.5 w-3.5" />
                        ) : (
                          <ChevronRight className="h-3.5 w-3.5" />
                        )}
                      </button>

                      {isExpanded && (
                        <div className="mt-2 space-y-1.5 pl-2 border-l-2 border-indigo-300 dark:border-indigo-700 max-h-48 overflow-y-auto">
                          {children.map((child) => (
                            <div
                              key={child.id}
                              className="p-2 rounded bg-muted/50 border border-border/60 text-xs flex items-center justify-between gap-2"
                            >
                              <div className="flex items-center gap-1.5 min-w-0">
                                <button
                                  type="button"
                                  onClick={() => handleOpenClaimViewer(child)}
                                  className="font-mono text-[11px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline shrink-0 cursor-pointer"
                                >
                                  #{child.id}
                                </button>
                                <span
                                  onClick={() => handleOpenClaimViewer(child)}
                                  className="truncate text-foreground font-medium hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer"
                                >
                                  {child.title}
                                </span>
                              </div>
                              <span className="font-mono font-semibold text-foreground shrink-0">
                                ₹{Number(child.amount).toFixed(2)}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <div className="pt-2.5 border-t border-border flex flex-col gap-2">
                  {/* Receipts list */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {expense.receipts && expense.receipts.length > 0 ? (
                      expense.receipts.map((rcpt) => (
                        <button
                          key={rcpt.id}
                          type="button"
                          onClick={() =>
                            setPreviewReceipt({
                              url: rcpt.sas_url || rcpt.url,
                              id: rcpt.id,
                            })
                          }
                          className="inline-flex items-center gap-1 text-xs font-normal text-muted-foreground hover:text-foreground bg-muted hover:bg-muted/80 px-2 py-0.5 rounded border border-border transition-colors cursor-pointer"
                          title="Click to preview receipt"
                        >
                          <FileText className="h-3 w-3" />
                          <span>Receipt #{rcpt.id}</span>
                          <ExternalLink className="h-2.5 w-2.5 opacity-60" />
                        </button>
                      ))
                    ) : (
                      <span className="text-xs text-muted-foreground italic">
                        No receipt attached
                      </span>
                    )}
                  </div>

                  {/* Actions: Edit (only if New) and Delete */}
                  <div className="flex items-center justify-end gap-1 pt-1 border-t border-border/40">
                    {isNew && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleOpenEditModal(expense)}
                        className="h-7 px-2 text-xs font-medium gap-1 text-muted-foreground hover:text-foreground"
                      >
                        <Pencil className="h-3 w-3" />
                        Edit
                      </Button>
                    )}

                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => handleDeleteExpense(expense.id)}
                      disabled={isProcessingId === expense.id}
                      className="h-7 w-7 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                      title="Delete Expense"
                    >
                      {isProcessingId === expense.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Trash2 className="h-3.5 w-3.5" />
                      )}
                    </Button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* LIST VIEW (TABLE) */
        <div className="rounded-xl border border-border bg-card shadow-sm overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent bg-muted/40">
                <TableHead className="w-[90px]">ID</TableHead>
                <TableHead className="w-[220px]">Title</TableHead>
                <TableHead className="w-[120px]">Date</TableHead>
                <TableHead className="w-[130px]">Amount</TableHead>
                <TableHead>Comment / Remarks</TableHead>
                <TableHead className="w-[150px]">Receipts</TableHead>
                <TableHead className="w-[90px] text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {displayedTopLevelExpenses.map((expense) => {
                const children = expenses.filter((e) => e.parent_id === expense.id);
                const hasChildren = children.length > 0;
                const isExpanded = expandedParentIds.has(expense.id);
                const isNew = (expense.status || "New") === "New";
                const totalClaimAmount =
                  Number(expense.amount) +
                  children.reduce((acc, c) => acc + (Number(c.amount) || 0), 0);

                return (
                  <React.Fragment key={expense.id}>
                    {/* Main Top-Level Row */}
                    <TableRow className={`hover:bg-muted/30 ${isExpanded ? "bg-muted/15" : ""}`}>
                      {/* ID Column with Expand Dropdown Chevron */}
                      <TableCell className="font-mono text-xs">
                        <div className="flex items-center gap-1.5">
                          {hasChildren ? (
                            <button
                              type="button"
                              onClick={() => toggleParentExpanded(expense.id)}
                              className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors cursor-pointer"
                              title={isExpanded ? "Collapse expenses" : "Expand expenses dropdown"}
                            >
                              {isExpanded ? (
                                <ChevronDown className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                              ) : (
                                <ChevronRight className="h-4 w-4" />
                              )}
                            </button>
                          ) : (
                            <span className="w-5" />
                          )}
                          <button
                            type="button"
                            onClick={() => handleOpenClaimViewer(expense)}
                            className="font-mono font-bold text-xs text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                            title="Click to view details"
                          >
                            #{expense.id}
                          </button>
                        </div>
                      </TableCell>

                      {/* Title Column */}
                      <TableCell className="font-medium text-foreground">
                        <button
                          type="button"
                          onClick={() => handleOpenClaimViewer(expense)}
                          className="text-foreground hover:text-indigo-600 dark:hover:text-indigo-400 font-semibold text-left transition-colors cursor-pointer"
                        >
                          {expense.title}
                        </button>
                      </TableCell>

                      {/* Date Column */}
                      <TableCell className="text-xs text-muted-foreground whitespace-nowrap">
                        {expense.exp_date
                          ? format(new Date(expense.exp_date), "dd MMM yyyy")
                          : "N/A"}
                      </TableCell>

                      {/* Amount Column */}
                      <TableCell className="whitespace-nowrap">
                        <div className="font-semibold text-foreground">
                          ₹{Number(expense.amount).toLocaleString("en-IN", {
                            minimumFractionDigits: 2,
                          })}
                        </div>
                        {hasChildren && (
                          <div className="text-[10px] text-muted-foreground font-mono">
                            Total: ₹{totalClaimAmount.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                          </div>
                        )}
                      </TableCell>

                      {/* Comment Column */}
                      <TableCell className="text-xs text-muted-foreground max-w-xs">
                        {expense.comment || <span className="italic text-muted-foreground/50">—</span>}
                      </TableCell>

                      {/* Receipts Column */}
                      <TableCell>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {expense.receipts && expense.receipts.length > 0 ? (
                            expense.receipts.map((rcpt) => (
                              <button
                                key={rcpt.id}
                                type="button"
                                onClick={() =>
                                  setPreviewReceipt({
                                    url: rcpt.sas_url || rcpt.url,
                                    id: rcpt.id,
                                  })
                                }
                                className="inline-flex items-center gap-1 text-xs font-normal text-muted-foreground hover:text-foreground bg-muted hover:bg-muted/80 px-2 py-0.5 rounded border border-border transition-colors cursor-pointer"
                                title="Click to preview receipt"
                              >
                                <FileText className="h-3 w-3" />
                                <span>#{rcpt.id}</span>
                                <ExternalLink className="h-2.5 w-2.5 opacity-60" />
                              </button>
                            ))
                          ) : (
                            <span className="text-xs text-muted-foreground/60 italic">None</span>
                          )}
                        </div>
                      </TableCell>

                      {/* Actions: Edit (only if New) and Delete */}
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-1">
                          {isNew && (
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => handleOpenEditModal(expense)}
                              className="h-7 w-7 text-muted-foreground hover:text-foreground"
                              title="Edit Expense"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </Button>
                          )}

                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => handleDeleteExpense(expense.id)}
                            disabled={isProcessingId === expense.id}
                            className="h-7 w-7 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                            title="Delete Expense"
                          >
                            {isProcessingId === expense.id ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Trash2 className="h-3.5 w-3.5" />
                            )}
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>

                    {/* EXPANDED DROPDOWN: Child Expenses Sub-Rows */}
                    {hasChildren && isExpanded && (
                      <>
                        {children.map((child) => {
                          const isChildNew = (child.status || "New") === "New";
                          return (
                            <TableRow
                              key={child.id}
                              className="bg-muted/25 hover:bg-muted/50 border-l-2 border-indigo-400 transition-colors"
                            >
                              {/* Nested Child ID */}
                              <TableCell className="pl-6 font-mono text-xs">
                                <div className="flex items-center gap-1.5">
                                  <CornerDownRight className="h-3.5 w-3.5 text-indigo-500 shrink-0" />
                                  <button
                                    type="button"
                                    onClick={() => handleOpenClaimViewer(child)}
                                    className="font-mono font-bold text-xs text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                                    title="Click to view details"
                                  >
                                    #{child.id}
                                  </button>
                                </div>
                              </TableCell>

                              {/* Child Title */}
                              <TableCell className="font-medium text-foreground text-xs">
                                <button
                                  type="button"
                                  onClick={() => handleOpenClaimViewer(child)}
                                  className="hover:text-indigo-600 dark:hover:text-indigo-400 text-left transition-colors cursor-pointer"
                                >
                                  {child.title}
                                </button>
                              </TableCell>

                              {/* Child Date */}
                              <TableCell className="text-xs text-muted-foreground whitespace-nowrap">
                                {child.exp_date
                                  ? format(new Date(child.exp_date), "dd MMM yyyy")
                                  : "N/A"}
                              </TableCell>

                              {/* Child Amount */}
                              <TableCell className="font-semibold text-foreground text-xs whitespace-nowrap">
                                ₹{Number(child.amount).toLocaleString("en-IN", {
                                  minimumFractionDigits: 2,
                                })}
                              </TableCell>

                              {/* Child Comment */}
                              <TableCell className="text-xs text-muted-foreground max-w-xs truncate">
                                {child.comment || <span className="italic text-muted-foreground/50">—</span>}
                              </TableCell>

                              {/* Child Receipts */}
                              <TableCell>
                                <div className="flex flex-wrap items-center gap-1.5">
                                  {child.receipts && child.receipts.length > 0 ? (
                                    child.receipts.map((rcpt) => (
                                      <button
                                        key={rcpt.id}
                                        type="button"
                                        onClick={() =>
                                          setPreviewReceipt({
                                            url: rcpt.sas_url || rcpt.url,
                                            id: rcpt.id,
                                          })
                                        }
                                        className="inline-flex items-center gap-1 text-xs font-normal text-muted-foreground hover:text-foreground bg-muted hover:bg-muted/80 px-2 py-0.5 rounded border border-border transition-colors cursor-pointer"
                                        title="Click to preview receipt"
                                      >
                                        <FileText className="h-3 w-3" />
                                        <span>#{rcpt.id}</span>
                                        <ExternalLink className="h-2.5 w-2.5 opacity-60" />
                                      </button>
                                    ))
                                  ) : (
                                    <span className="text-xs text-muted-foreground/60 italic">None</span>
                                  )}
                                </div>
                              </TableCell>

                              {/* Child Actions: Edit (only if New) & Delete */}
                              <TableCell className="text-right">
                                <div className="flex items-center justify-end gap-1">
                                  {isChildNew && (
                                    <Button
                                      variant="ghost"
                                      size="icon"
                                      onClick={() => handleOpenEditModal(child)}
                                      className="h-6 w-6 text-muted-foreground hover:text-foreground"
                                      title="Edit Expense"
                                    >
                                      <Pencil className="h-3 w-3" />
                                    </Button>
                                  )}

                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    onClick={() => handleDeleteExpense(child.id)}
                                    disabled={isProcessingId === child.id}
                                    className="h-6 w-6 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                                    title="Delete Expense"
                                  >
                                    {isProcessingId === child.id ? (
                                      <Loader2 className="h-3 w-3 animate-spin" />
                                    ) : (
                                      <Trash2 className="h-3 w-3" />
                                    )}
                                  </Button>
                                </div>
                              </TableCell>
                            </TableRow>
                          );
                        })}
                      </>
                    )}
                  </React.Fragment>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}

      {/* Add / Edit Expense Modal Form */}
      <AddExpenseDialog
        open={isAddExpenseOpen}
        onOpenChange={setIsAddExpenseOpen}
        onSubmit={handleExpenseSubmit}
        initialData={editingExpense}
      />

      {/* View Expense Claim Modal with Approval Actions */}
      <ViewExpenseClaimDialog
        open={Boolean(viewingClaimExpense)}
        onOpenChange={(open) => !open && setViewingClaimExpense(null)}
        primaryExpense={viewingClaimExpense}
        allExpenses={expenses}
        onEditExpense={handleOpenEditModal}
        onApproveExpense={canApprove ? handleApproveExpense : undefined}
        onCloseExpense={canApprove ? handleCloseExpense : undefined}
        onDeleteExpense={handleDeleteExpense}
        isProcessingId={isProcessingId}
      />

      {/* Receipt Quick Preview Dialog Modal */}
      <Dialog
        open={Boolean(previewReceipt)}
        onOpenChange={(open) => !open && setPreviewReceipt(null)}
      >
        <DialogContent className="max-w-4xl w-[95vw] h-[85vh] p-0 overflow-hidden flex flex-col border border-slate-200 bg-white shadow-2xl rounded-2xl">
          <DialogHeader className="px-6 py-3.5 border-b border-slate-100 flex flex-row items-center justify-between bg-white">
            <div className="flex items-center gap-2.5">
              <div className="h-8 w-8 rounded-lg bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-600">
                <FileText className="h-4 w-4" />
              </div>
              <DialogTitle className="text-base font-semibold text-slate-900">
                Receipt #{previewReceipt?.id}
              </DialogTitle>
            </div>
            {previewReceipt && (
              <div className="flex items-center gap-2 pr-6">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => window.open(previewReceipt.url, "_blank")}
                  className="text-xs h-8 gap-1.5 bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
                >
                  <ExternalLink className="h-3.5 w-3.5 text-slate-500" />
                  Open in New Tab
                </Button>
              </div>
            )}
          </DialogHeader>

          <div className="flex-1 w-full h-full bg-slate-100/70 flex items-center justify-center p-4 overflow-hidden">
            {previewReceipt?.url?.split("?")[0].toLowerCase().endsWith(".pdf") ? (
              <iframe
                src={`${previewReceipt.url}#toolbar=1`}
                title={`Receipt #${previewReceipt.id}`}
                className="w-full h-full rounded-xl border border-slate-200/80 bg-white shadow-sm"
              />
            ) : (
              <img
                src={previewReceipt?.url}
                alt={`Receipt #${previewReceipt?.id}`}
                className="max-h-full max-w-full object-contain rounded-xl shadow-sm border border-slate-200/80 bg-white p-1"
              />
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default withAuth(PorterTrackerPage, [1, 2, 4, 7, 8, 10, 133, 270]);
