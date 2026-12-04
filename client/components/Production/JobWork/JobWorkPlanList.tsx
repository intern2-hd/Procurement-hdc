"use client";

import { useState } from "react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Briefcase,
  Calendar,
  ChevronDown,
  ChevronRight,
  Clock,
  Loader2,
  Package,
  Search,
  Building,
  FileText,
  Pen,
  Truck,
  CheckCircle2,
  CheckCircle,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { JobWorkPlanResponse, JobWorkPlanService } from "@/middleware/services/procurement/JobWorkPlanService";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import CreateJobWorkForm from "./CreateJobWorkForm";
import { cn } from "@/lib/utils";

interface JobWorkPlanListProps {
  plans: JobWorkPlanResponse[];
  products?: any[];
  vendors?: any[];
  isLoadingProducts?: boolean;
  isLoadingVendors?: boolean;
  onRefresh?: () => void;
  selectedLocation?: string;
  onLocationChange?: (location: string) => void;
  isDelhiUser?: boolean;
}

const getStatusBadge = (status?: string) => {
  const s = status || "PR";
  switch (s) {
    case "PR":
      return { label: "PR Created", className: "bg-blue-50 text-blue-700 border-blue-200" };
    case "RFQ":
      return { label: "RFQ Sent", className: "bg-amber-50 text-amber-700 border-amber-200" };
    case "POREQ":
      return { label: "PO-REQ Raised", className: "bg-purple-50 text-purple-700 border-purple-200" };
    case "PO":
      return { label: "PO Released", className: "bg-indigo-50 text-indigo-700 border-indigo-200" };
    case "GateEntry":
      return { label: "Gate Entry", className: "bg-cyan-50 text-cyan-700 border-cyan-200" };
    case "ParcelIdentification":
      return { label: "Parcel ID / QC", className: "bg-orange-50 text-orange-700 border-orange-200" };
    case "Completed":
      return { label: "Completed", className: "bg-emerald-50 text-emerald-700 border-emerald-200" };
    case "Cancelled":
      return { label: "Cancelled", className: "bg-red-50 text-red-700 border-red-200" };
    default:
      return { label: s, className: "bg-slate-100 text-slate-700 border-slate-200" };
  }
};

const isPlanCompleted = (plan: JobWorkPlanResponse) => {
  return (
    plan.status === "Completed" ||
    Boolean(plan.is_completed) ||
    Boolean(plan.closed_at) ||
    Boolean((plan.gate_entries_count ?? 0) > 0 && plan.is_po_closed)
  );
};

export default function JobWorkPlanList({
  plans,
  products = [],
  vendors = [],
  isLoadingProducts = false,
  isLoadingVendors = false,
  onRefresh,
  selectedLocation = "All",
  onLocationChange,
  isDelhiUser = false,
}: JobWorkPlanListProps) {
  const router = useRouter();
  const [currentTab, setCurrentTab] = useState<"active" | "completed" | "all">("active");
  const [searchTerm, setSearchTerm] = useState("");
  const [expandedPlanIds, setExpandedPlanIds] = useState<Record<number, boolean>>({});
  const [editingPlan, setEditingPlan] = useState<JobWorkPlanResponse | null>(null);
  const [isLoadingEditId, setIsLoadingEditId] = useState<number | null>(null);

  const handleStartEdit = async (planItem: JobWorkPlanResponse, e: React.MouseEvent) => {
    e.stopPropagation();
    setIsLoadingEditId(planItem.id);
    try {
      const res = await JobWorkPlanService.getPlanById(planItem.id);
      if (res.data?.is_pr_approved) {
        toast.error("Cannot edit: Linked PR has already been reviewed or approved and is locked.");
        onRefresh?.();
        return;
      }
      setEditingPlan(res.data || planItem);
    } catch {
      setEditingPlan(planItem);
    } finally {
      setIsLoadingEditId(null);
    }
  };

  const toggleExpand = (id: number, e: React.MouseEvent) => {
    e.stopPropagation();
    setExpandedPlanIds((prev) => ({
      ...prev,
      [id]: !prev[id],
    }));
  };

  const baseFilteredPlans = plans.filter((plan) => {
    // If Delhi user, strictly only allow plans matching Delhi
    if (isDelhiUser && (!plan.location || !plan.location.toLowerCase().includes("delhi"))) {
      return false;
    }
    // If specific location selected
    if (!isDelhiUser && selectedLocation && selectedLocation !== "All") {
      if (!plan.location || !plan.location.toLowerCase().includes(selectedLocation.toLowerCase())) {
        return false;
      }
    }
    const matchName = plan.plan_name.toLowerCase().includes(searchTerm.toLowerCase());
    const matchPr = plan.pr_id ? String(plan.pr_id).includes(searchTerm) : false;
    const matchSku = plan.items.some((item) =>
      (item.sku_code || "").toLowerCase().includes(searchTerm.toLowerCase())
    );
    const matchVendor = plan.items.some((item) =>
      (item.vendor_name || "").toLowerCase().includes(searchTerm.toLowerCase())
    );
    return matchName || matchPr || matchSku || matchVendor;
  });

  const activePlans = baseFilteredPlans.filter((p) => !isPlanCompleted(p));
  const completedPlans = baseFilteredPlans.filter((p) => isPlanCompleted(p));

  const filteredPlans =
    currentTab === "active"
      ? activePlans
      : currentTab === "completed"
      ? completedPlans
      : baseFilteredPlans;

  return (
    <div className="space-y-4">
      {/* ── TABS: Active vs Completed vs All ────────────────── */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50/80 p-2 rounded-2xl border border-slate-200/80">
        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={() => setCurrentTab("active")}
            className={cn(
              "flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-all",
              currentTab === "active"
                ? "bg-slate-900 text-white shadow-sm"
                : "bg-white text-slate-600 hover:bg-slate-100 border border-slate-200"
            )}
          >
            <Clock className="w-3.5 h-3.5 text-indigo-400" />
            <span>Active Plans</span>
            <span
              className={cn(
                "text-[10px] font-mono font-bold px-2 py-0.5 rounded-full",
                currentTab === "active"
                  ? "bg-indigo-500/30 text-indigo-200"
                  : "bg-slate-200 text-slate-700"
              )}
            >
              {activePlans.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setCurrentTab("completed")}
            className={cn(
              "flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-all",
              currentTab === "completed"
                ? "bg-emerald-600 text-white shadow-sm"
                : "bg-white text-emerald-800 hover:bg-emerald-50 border border-emerald-200"
            )}
          >
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-300" />
            <span>Completed</span>
            <span
              className={cn(
                "text-[10px] font-mono font-bold px-2 py-0.5 rounded-full",
                currentTab === "completed"
                  ? "bg-emerald-800 text-emerald-100"
                  : "bg-emerald-100 text-emerald-800"
              )}
            >
              {completedPlans.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setCurrentTab("all")}
            className={cn(
              "flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold uppercase tracking-wider transition-all",
              currentTab === "all"
                ? "bg-slate-800 text-white"
                : "bg-white text-slate-500 hover:bg-slate-100 border border-slate-200"
            )}
          >
            <span>All Plans</span>
            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-full bg-slate-200 text-slate-600">
              {baseFilteredPlans.length}
            </span>
          </button>
        </div>

        <div className="text-xs text-slate-400 font-bold uppercase tracking-wider px-2">
          Showing {filteredPlans.length} of {plans.length} plans
        </div>
      </div>

      {/* Search & Location Filter Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3 w-full sm:w-auto">
          <div className="relative w-full sm:w-80">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <Input
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search by plan name, PR #, SKU, or vendor..."
              className="pl-10 h-11 bg-slate-50 border-slate-200 rounded-2xl text-xs font-medium focus:ring-indigo-500"
            />
          </div>

          {/* Location Selector */}
          {isDelhiUser ? (
            <div className="h-11 px-4 rounded-2xl border border-amber-300 bg-amber-50 text-amber-900 text-xs font-bold flex items-center justify-center gap-1.5 shrink-0 shadow-xs">
              <span>📍 Delhi Only</span>
            </div>
          ) : onLocationChange ? (
            <Select value={selectedLocation || "All"} onValueChange={onLocationChange}>
              <SelectTrigger className="h-11 w-44 rounded-2xl bg-slate-50 border-slate-200 text-xs font-bold text-slate-700">
                <SelectValue placeholder="Select Location" />
              </SelectTrigger>
              <SelectContent className="z-[99999]">
                <SelectItem value="All" className="text-xs font-medium">All Locations</SelectItem>
                <SelectItem value="Ahmedabad" className="text-xs font-medium">Ahmedabad</SelectItem>
                <SelectItem value="Delhi" className="text-xs font-medium">Delhi</SelectItem>
              </SelectContent>
            </Select>
          ) : null}
        </div>
      </div>

      {/* Plans List */}
      {filteredPlans.length === 0 ? (
        <div className="bg-white border border-slate-100 rounded-[2rem] p-12 text-center space-y-3">
          <div className="mx-auto w-16 h-16 rounded-full bg-indigo-50 flex items-center justify-center text-indigo-500">
            <Briefcase className="w-8 h-8" />
          </div>
          <h3 className="text-lg font-black uppercase italic tracking-tight text-slate-800">
            {currentTab === "completed"
              ? "No Completed Job Work Plans"
              : plans.length === 0
              ? "No Job Work Plans Created Yet"
              : "No Matching Plans Found"}
          </h3>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            {currentTab === "completed"
              ? "Plans automatically move here when gate entries are done and the PO status is closed in ERP (/procurement/add-new-purchse-order), or when formally completed."
              : plans.length === 0
              ? 'Click the "+ Create Job Work" button at the top right to start your first subcontracting work plan.'
              : "Try adjusting your search term."}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredPlans.map((plan) => {
            const isExpanded = !!expandedPlanIds[plan.id];
            const totalQuantity = plan.items.reduce(
              (acc, item) => acc + (Number(item.qty) || 0),
              0
            );
            const distinctVendors = Array.from(
              new Set(plan.items.map((i) => i.vendor_name).filter(Boolean))
            );
            const isCompleted = isPlanCompleted(plan);
            const statusInfo = getStatusBadge(isCompleted ? "Completed" : plan.status);
            const canEdit = !plan.is_pr_approved && !isCompleted;

            return (
              <div
                key={plan.id}
                className={cn(
                  "bg-white border rounded-[1.8rem] shadow-sm transition-all overflow-hidden",
                  isCompleted ? "border-emerald-200/80 bg-emerald-50/10" : "border-slate-100 hover:border-slate-200"
                )}
              >
                {/* Plan Header Card - Clicking card opens Workspace */}
                <div
                  onClick={() => router.push(`/worker-task-master/job-work-plan/${plan.id}`)}
                  className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 cursor-pointer hover:bg-slate-50/50 transition-colors group"
                >
                  <div className="flex items-center gap-4">
                    {/* Expand Arrow Button on left side ONLY */}
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      title={isExpanded ? "Collapse Items" : "Expand Items"}
                      onClick={(e) => toggleExpand(plan.id, e)}
                      className="h-8 w-8 rounded-full bg-slate-100 text-slate-600 hover:bg-indigo-50 hover:text-indigo-600 shrink-0 transition-colors"
                    >
                      {isExpanded ? (
                        <ChevronDown className="h-4 w-4" />
                      ) : (
                        <ChevronRight className="h-4 w-4" />
                      )}
                    </Button>

                    <div>
                      <div className="flex items-center gap-2.5 flex-wrap">
                        <h4 className="text-base font-black uppercase text-slate-800 group-hover:text-indigo-600 tracking-tight transition-colors">
                          {plan.plan_name}
                        </h4>

                        {/* Completed Status Badge */}
                        {isCompleted ? (
                          <Badge className="text-[10px] font-black px-2.5 py-0.5 border rounded-full bg-emerald-50 text-emerald-800 border-emerald-300">
                            Completed ✓
                          </Badge>
                        ) : plan.status && plan.status !== "PR" ? (
                          <Badge
                            className={cn(
                              "text-[10px] font-bold px-2.5 py-0.5 border rounded-full",
                              statusInfo.className
                            )}
                          >
                            {statusInfo.label}
                          </Badge>
                        ) : null}

                        {/* Linked PR Badge */}
                        {plan.pr_id && (
                          <Link
                            href={`/procurement/prs/${plan.pr_id}`}
                            onClick={(e) => e.stopPropagation()}
                            className="inline-flex items-center gap-1 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 border border-indigo-200 text-[10px] font-bold px-2.5 py-0.5 rounded-full transition-colors"
                          >
                            <FileText className="w-3 h-3" />
                            PR #{plan.pr_id}
                          </Link>
                        )}

                        {/* Step 3: Final Issued Badge */}
                        {plan.all_items_final_issued && (
                          <span className="inline-flex items-center gap-1 bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold px-2.5 py-0.5 rounded-full">
                            Final Issued ✓
                          </span>
                        )}

                        {/* PO Released Badge */}
                        {plan.is_po_released && plan.po_number && (
                          <span className="inline-flex items-center gap-1 bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-bold px-2.5 py-0.5 rounded-full">
                            PO #{plan.po_number}
                          </span>
                        )}

                        {/* PO Closed in ERP Badge */}
                        {plan.is_po_closed && (
                          <span className="inline-flex items-center gap-1 bg-teal-50 text-teal-800 border border-teal-300 text-[10px] font-black px-2.5 py-0.5 rounded-full uppercase tracking-wider shadow-2xs">
                            <CheckCircle2 className="w-3 h-3 text-teal-600 shrink-0" />
                            PO Closed (ERP)
                          </span>
                        )}

                        {/* Gate Entries Count Badge */}
                        {typeof plan.gate_entries_count === "number" && (
                          <span
                            className={cn(
                              "inline-flex items-center gap-1.5 text-[10px] font-black px-2.5 py-0.5 rounded-full uppercase tracking-wider border shadow-2xs",
                              plan.gate_entries_count > 0
                                ? "bg-cyan-50 text-cyan-900 border-cyan-300"
                                : "bg-slate-50 text-slate-500 border-slate-200"
                            )}
                          >
                            <Truck className="w-3 h-3 text-cyan-600 shrink-0" />
                            {plan.gate_entries_count} {plan.gate_entries_count === 1 ? "Gate Entry" : "Gate Entries"} Done
                          </span>
                        )}

                        {/* Next Action Required Pill */}
                        {plan.inward_action_label && (
                          <span
                            className={cn(
                              "inline-flex items-center gap-1 text-[10px] font-black px-2.5 py-0.5 rounded-full uppercase tracking-wider border shadow-2xs",
                              plan.inward_action_badge || "bg-indigo-50 text-indigo-700 border-indigo-200"
                            )}
                          >
                            <span className="w-1.5 h-1.5 rounded-full bg-current shrink-0 animate-pulse" />
                            {plan.inward_action_label}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-3 mt-1.5 text-[11px] font-medium text-slate-400 flex-wrap">
                        <span className="flex items-center gap-1">
                          <Calendar className="w-3.5 h-3.5" />
                          {new Date(plan.created_at).toLocaleDateString()}
                        </span>
                        {plan.location && (
                          <>
                            <span>•</span>
                            <span className="text-slate-600 font-semibold">{plan.location}</span>
                          </>
                        )}
                        <span>•</span>
                        <span className="flex items-center gap-1">
                          <Package className="w-3.5 h-3.5" />
                          {plan.items.length} SKUs ({totalQuantity.toLocaleString()} Units)
                        </span>
                        {distinctVendors.length > 0 && (
                          <>
                            <span>•</span>
                            <span className="flex items-center gap-1">
                              <Building className="w-3.5 h-3.5" />
                              {distinctVendors.join(", ")}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 self-end md:self-auto flex-wrap">
                    <div className="text-right hidden sm:block">
                      <div className="text-xs font-black text-indigo-600 uppercase">
                        {totalQuantity.toLocaleString()} Total Units
                      </div>
                      <div className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">
                        {plan.items.length} Line Items
                      </div>
                    </div>

                    {/* 🚀 QUICK ACTION: Proceed directly to Inward or Materials Tab */}
                    <Button
                      type="button"
                      size="sm"
                      onClick={(e) => {
                        e.stopPropagation();
                        const targetTab = isCompleted
                          ? "inward-tracking"
                          : (plan.gate_entries_count ?? 0) > 0
                          ? "inward-tracking"
                          : "material-issue";
                        router.push(`/worker-task-master/job-work-plan/${plan.id}?tab=${targetTab}`);
                      }}
                      className={cn(
                        "h-9 px-4 rounded-xl font-black text-[11px] uppercase tracking-wider flex items-center gap-1.5 shadow-sm transition-all active:scale-95",
                        isCompleted
                          ? "bg-emerald-600 hover:bg-emerald-700 text-white"
                          : (plan.gate_entries_count ?? 0) > 0
                          ? "bg-slate-900 hover:bg-slate-800 text-white"
                          : "bg-indigo-600 hover:bg-indigo-500 text-white"
                      )}
                    >
                      {isCompleted ? (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5 text-white shrink-0" />
                          <span>View Completed</span>
                        </>
                      ) : (plan.gate_entries_count ?? 0) > 0 ? (
                        <>
                          <Truck className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                          <span>Proceed to Inward ({plan.gate_entries_count})</span>
                        </>
                      ) : (
                        <>
                          <Package className="w-3.5 h-3.5 text-indigo-300 shrink-0" />
                          <span>Issue Materials</span>
                        </>
                      )}
                      <ChevronRight className="w-3.5 h-3.5 ml-0.5" />
                    </Button>

                    {/* Simple Pen Icon: ONLY VISIBLE IF PR IS NOT APPROVED */}
                    {canEdit && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        title="Edit Plan"
                        disabled={isLoadingEditId === plan.id}
                        onClick={(e) => handleStartEdit(plan, e)}
                        className="h-8 w-8 rounded-full text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 transition-all shrink-0"
                      >
                        {isLoadingEditId === plan.id ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Pen className="w-4 h-4" />
                        )}
                      </Button>
                    )}
                  </div>
                </div>

                {/* Expanded Details Table (Only on clicking the arrow) */}
                {isExpanded && (
                  <div className="border-t border-slate-100 bg-slate-50/40 p-5 animate-in fade-in duration-200">
                    <div className="border border-slate-200/60 rounded-xl overflow-hidden bg-white shadow-xs">
                      <Table>
                        <TableHeader className="bg-slate-50">
                          <TableRow className="border-slate-100">
                            <TableHead className="text-[10px] font-black uppercase text-slate-400 py-3 pl-5">
                              Product / SKU
                            </TableHead>
                            <TableHead className="text-center text-[10px] font-black uppercase text-slate-400">
                              Assigned QTY
                            </TableHead>
                            <TableHead className="text-[10px] font-black uppercase text-slate-400">
                              Vendor
                            </TableHead>
                            <TableHead className="text-[10px] font-black uppercase text-slate-400">
                              Vendor Rate
                            </TableHead>
                            <TableHead className="text-[10px] font-black uppercase text-slate-400">
                              Process Type
                            </TableHead>
                            <TableHead className="text-[10px] font-black uppercase text-slate-400">
                              Deadline
                            </TableHead>
                            <TableHead className="text-[10px] font-black uppercase text-slate-400">
                              Remarks
                            </TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {plan.items.map((item, idx) => (
                            <TableRow key={idx} className="border-slate-100">
                              <TableCell className="font-bold text-slate-800 pl-5">
                                {item.sku_code}
                              </TableCell>
                              <TableCell className="text-center font-black text-indigo-600">
                                {item.qty?.toLocaleString()}
                              </TableCell>
                              <TableCell className="text-xs font-medium text-slate-700">
                                {item.vendor_name || (
                                  <span className="text-slate-400 italic">Not Assigned</span>
                                )}
                              </TableCell>
                              <TableCell className="text-xs font-bold text-slate-800">
                                {item.vendor_rate !== undefined && item.vendor_rate > 0 ? (
                                  <span>₹{item.vendor_rate.toFixed(2)}</span>
                                ) : (
                                  <span className="text-slate-400">—</span>
                                )}
                              </TableCell>
                              <TableCell className="text-xs font-medium text-slate-600">
                                {item.process_type ? (
                                  <span className="bg-slate-100 px-2 py-0.5 rounded text-[11px] font-medium text-slate-700">
                                    {item.process_type}
                                  </span>
                                ) : (
                                  <span className="text-slate-400">—</span>
                                )}
                              </TableCell>
                              <TableCell className="text-xs font-medium text-slate-600">
                                {item.deadline ? (
                                  <span className="flex items-center gap-1.5">
                                    <Clock className="w-3.5 h-3.5 text-slate-400" />
                                    {item.deadline}
                                  </span>
                                ) : (
                                  <span className="text-slate-400 italic">—</span>
                                )}
                              </TableCell>
                              <TableCell className="text-xs text-slate-600 max-w-[200px]">
                                {item.remarks ? (
                                  <span className="break-words">{item.remarks}</span>
                                ) : (
                                  <span className="text-slate-400 italic">—</span>
                                )}
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* ── EDIT DIALOG (ONLY ACCESSIBLE FOR UNAPPROVED PLANS) ── */}
      {editingPlan && (
        <Dialog
          open={!!editingPlan}
          onOpenChange={(val) => {
            if (!val) setEditingPlan(null);
          }}
        >
          <DialogContent className="max-w-[85vw] w-[85vw] max-h-[90vh] overflow-y-auto rounded-[3rem] border-none shadow-[0_0_100px_rgba(0,0,0,0.4)]">
            <DialogHeader className="pb-4 border-b border-slate-100">
              <DialogTitle className="text-2xl font-black uppercase italic tracking-tight text-slate-800 flex items-center gap-2">
                <Pen className="w-5 h-5 text-indigo-600" />
                Edit Job Work Plan &amp; Synchronize PR
              </DialogTitle>
            </DialogHeader>
            <div className="py-4">
              <CreateJobWorkForm
                products={products}
                vendors={vendors}
                isLoadingProducts={isLoadingProducts}
                isLoadingVendors={isLoadingVendors}
                isEdit={true}
                initialData={{
                  id: editingPlan.id,
                  pr_id: editingPlan.pr_id || undefined,
                  planName: editingPlan.plan_name,
                  location: editingPlan.location,
                  items: editingPlan.items.map((item) => ({
                    sku_id: item.sku_id,
                    sku_code: item.sku_code,
                    qty: item.qty,
                    vendor_id: item.vendor_id ? String(item.vendor_id) : "",
                    vendor_name: item.vendor_name || "",
                    vendor_rate: item.vendor_rate,
                    process_type: item.process_type || "Stitching",
                    deadline: item.deadline || undefined,
                    remarks: item.remarks || "",
                    bom_components: [],
                    selected_bom_ids: [],
                    bom_expanded: false,
                  })),
                }}
                onSuccess={() => {}}
                onEditSuccess={() => {
                  setEditingPlan(null);
                  onRefresh?.();
                }}
              />
            </div>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
