"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { TicketBifurcation } from "@/middleware/models/project-house/ticketBifurcation";
import { User } from "@/middleware/models/User";
import {
  Pencil,
  Eye,
  Package,
  PlusCircle,
  History,
  Clock,
  Calendar,
  MessageSquare,
  Lock,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipTrigger,
  TooltipContent,
  TooltipProvider,
} from "@/components/ui/tooltip";
import SkuQtyEditor from "./SkuQtyEditor";
import { Product, ProductsService, ProductCategoriesService } from "@/middleware";
import { ProductCategory } from "@/middleware/models/product-master/ProductCategory";
import { PrintLabelService } from "@/middleware/services/product-master/PrintLabelService";
import { TicketServices } from "@/middleware/services/project-house/ticketServices";
import { ManufacturingPlanService } from "@/middleware/services/mfg_plan/mfg_plan_services";
import { toast } from "sonner";
import useSearchStore from "@/stores/searchStore";
import SKUCompletionQtyEditor from "./skuCompletionqty";
import { sub, formatDistanceToNow } from "date-fns";
import StatusDialog from "./statusDialog";
import { OpenAPI } from "@/middleware/core/OpenAPI";

interface SkuQty {
  sku_id: number;
  qty: number;
}

interface StatusUpdateBody {
  status: string;
}

interface SubTicketPreviewProps {
  parentTicket: TicketBifurcation;
  subTickets: TicketBifurcation[];
  allUsers: User[];
  onRefresh: () => void;
  isGlobalView?: boolean;
  isClosedTab?: boolean;
}

interface SkuCompletionQty {
  assigned_qty?: number;
  sku_id: number;
  qty: number;
  bin?: string;
  sent_qty?: number;
  received_qty?: number;
  product_tally_voucher_no?: string | null;
  // is_final?: boolean;
}

type SortField = "project_id" | "deadline_date" | "none";
type SortOrder = "asc" | "desc";

const isOverdue = (
  deadlineDateString: string | null | undefined,
  status: string | null | undefined,
): boolean => {
  if (!deadlineDateString) return false;

  const deadline = new Date(deadlineDateString);
  const today = new Date();

  // Set the time of both dates to midnight for a fair day-to-day comparison
  deadline.setHours(0, 0, 0, 0);
  today.setHours(0, 0, 0, 0);

  // Check if the ticket is open (not completed or cancelled)
  const isOpen = !["Completed", "Cancelled"].includes(status || "");

  // Deadline passed AND the ticket is still open
  return isOpen && deadline.getTime() < today.getTime();
};

const toISODate = (dateString: string | null | undefined): string => {
  if (!dateString) return "";
  const d = new Date(dateString);
  if (isNaN(d.getTime())) return "";
  return d.toISOString().split("T")[0];
};

const formatDate = (dateString: string | null | undefined): string => {
  if (!dateString) return "N/A";
  try {
    return new Date(dateString).toLocaleDateString("en-GB");
  } catch {
    return dateString;
  }
};

const truncateText = (
  text: string | null | undefined,
  maxLength: number = 100,
): string => {
  if (!text) return "—";
  if (text.length <= maxLength) return text;
  return text.substring(0, maxLength) + "...";
};

export default function PreviewSubTicket({
  parentTicket,
  subTickets,
  allUsers,
  onRefresh,
  isGlobalView = false,
  isClosedTab = false,
}: SubTicketPreviewProps) {
  const [allSkus, setAllSkus] = useState<Product[]>([]);
  const [allCategories, setAllCategories] = useState<ProductCategory[]>([]);
  const [skuDialogOpen, setSkuDialogOpen] = useState(false);
  const [editingSkus, setEditingSkus] = useState<SkuQty[]>([]);
  const [selectedTicketId, setSelectedTicketId] = useState<number | null>(null);

  const [skuViewDialogOpen, setSkuViewDialogOpen] = useState(false);
  const [viewSkus, setViewSkus] = useState<SkuQty[]>([]);
  const [viewTicketId, setViewTicketId] = useState<number | null>(null);
  const [initialIsFinal, setInitialIsFinal] = useState<boolean | null>(null);

  // States for SKU view and sync
  const [selectedSkuIds, setSelectedSkuIds] = useState<number[]>([]);
  const [mode, setMode] = useState("existing"); // "existing" | "new"
  const [plans, setPlans] = useState<any[]>([]);
  const [selectedPlanId, setSelectedPlanId] = useState<string | null>(null);
  const [newPlanName, setNewPlanName] = useState("");
  const [isSubmittingSkuSync, setIsSubmittingSkuSync] = useState(false);

  // States for follow-on remarks
  const [followOnOpen, setFollowOnOpen] = useState(false);
  const [newRemark, setNewRemark] = useState("");
  const [selectedTicket, setSelectedTicket] = useState<any>(null);
  const [isSubmittingRemark, setIsSubmittingRemark] = useState(false);

  const [openStatusDialog, setOpenStatusDialog] = useState(false);
  const [activeTicketId, setActiveTicketId] = useState<number | null>(null);
  const [activeTicket, setActiveTicket] = useState<TicketBifurcation | null>(null);
  const [statusTickets, setStatusTickets] =
    useState<TicketBifurcation[]>(subTickets);
  const [skuDialogError, setSkuDialogError] = useState<string | null>(null);
  const [isUnlocking, setIsUnlocking] = useState(false);
  // completion qty view state
  const [completionDialogOpen, setCompletionDialogOpen] = useState(false);
  const [editingCompletionSkus, setEditingCompletionSkus] = useState<
    SkuCompletionQty[]
  >([]);
  const [selectedCompletionTicketId, setSelectedCompletionTicketId] = useState<
    number | null
  >(null);

  const [completionViewDialogOpen, setCompletionViewDialogOpen] = useState(false);
  const [viewCompletionSkus, setViewCompletionSkus] = useState<SkuCompletionQty[]>(
    [],
  );
  const [viewCompletionTicketId, setViewCompletionTicketId] = useState<
    number | null
  >(null);

  const searchTerm = useSearchStore((state) => state.searchTerm);

  const [statusUpdating, setStatusUpdating] = useState<number | null>(null);
  const [newStatus, setNewStatus] = useState<string | null>(null);

  const [sortConfig, setSortConfig] = useState<{
    field: SortField;
    order: SortOrder;
  }>({
    field: "deadline_date", // Default sort
    order: "asc",
  });

  const [activeFilter, setActiveFilter] = useState<
    | "bulk"
    | "inventory"
    | "All"
    | "marketing"
    | "customer-query"
    | "packaging"
    | "warehouse"
    | "repair-maintenance"
  >("bulk");

  const [remarksDialogOpen, setRemarksDialogOpen] = useState(false);
  const [viewRemarks, setViewRemarks] = useState<string | null>(null);

  // Activity History State
  const [logDialogOpen, setLogDialogOpen] = useState(false);
  const [selectedLogs, setSelectedLogs] = useState<string | null>(null);
  const [logTicketId, setLogTicketId] = useState<number | null>(null);
  const [deadlineUpdating, setDeadlineUpdating] = useState<number | null>(null);
  const [pendingDeadlines, setPendingDeadlines] = useState<Record<number, string>>(
    {},
  );

  const openStatuses = ["Accepted", "Raised"];
  const closedStatuses = ["Completed", "Cancelled"];

  useEffect(() => {
    if (skuViewDialogOpen) {
      setSelectedSkuIds(viewSkus.map((s) => s.sku_id));
    }
  }, [skuViewDialogOpen, viewSkus]);

  useEffect(() => {
    if (skuViewDialogOpen) {
      ManufacturingPlanService.listOpenPlans().then((res: any) => setPlans(res?.data || res));
    }
  }, [skuViewDialogOpen]);

  useEffect(() => {
    setStatusTickets(subTickets);
  }, [subTickets]);

  const openFollowOnDialog = (ticket: any) => {
    setSelectedTicket(ticket);
    setNewRemark("");
    setFollowOnOpen(true);
  };

  const submitFollowOn = async () => {
    const ticketId = selectedTicket?.project_id || selectedTicket;

    if (!newRemark.trim() || !ticketId) {
      toast.error("Invalid Ticket ID");
      return;
    }

    setIsSubmittingRemark(true);
    try {
      const res = await TicketServices.addFollowOn(
        ticketId,
        { follow_on_remarks: newRemark },
      );

      if (res) {
        toast.success("Remark added successfully!");

        // Update local state
        setStatusTickets((prevTickets) =>
          prevTickets.map((t) =>
            t.project_id === ticketId ? { ...t, follow_on_remarks: newRemark } : t,
          ),
        );

        setNewRemark("");
        setFollowOnOpen(false);
      }
    } catch (error: any) {
      toast.error("Failed to add remark.");
    } finally {
      setIsSubmittingRemark(false);
    }
  };

  const handleSkuSync = async () => {
    if (mode === "existing" && !selectedPlanId) {
      return toast.error("Please select an existing plan");
    }
    if (mode === "new" && !newPlanName.trim()) {
      return toast.error("Please enter a new plan name");
    }
    if (viewTicketId === null) {
      return toast.error("Ticket could not be identified");
    }

    const selectedSkusToSync = viewSkus.filter((s) => selectedSkuIds.includes(s.sku_id));
    if (selectedSkusToSync.length === 0) {
      return toast.error("Please select at least one SKU to sync");
    }

    setIsSubmittingSkuSync(true);

    try {
      const payload = {
        plan_name: mode === "new" ? newPlanName : "",
        plan_month: new Date().getMonth() + 1,
        plan_year: new Date().getFullYear(),
        items: selectedSkusToSync.map((s) => ({
          sku_id: s.sku_id,
          qty: s.qty,
          ticket_id: viewTicketId,
          remark: `Synced from Ticket #${viewTicketId}`,
        })),
      };

      if (mode === "new") {
        await ManufacturingPlanService.createPlan(payload);
      } else {
        await ManufacturingPlanService.updatePlanItems(
          Number(selectedPlanId),
          payload
        );
      }

      toast.success("SKUs successfully synced to plan");
      setSkuViewDialogOpen(false);

      setNewPlanName("");
      setSelectedPlanId(null);
    } catch (e) {
      console.error("Sync Error:", e);
      toast.error("Sync failed");
    } finally {
      setIsSubmittingSkuSync(false);
    }
  };

  // const isSaving = statusUpdating === parentTicket.project_id;
  const printableTypes = [
    "Inventory",
    "Pendency",
    "Bulk",
    "PMN",
    "Order",
    "NPD",
    "NPD-Customer-Query",
    "Gate-Pass(GP Returnable)",
    "PMN-Customer-Query",
    "Order-Customer-Query",
    "Customization-Customer-Query",
    "Gate-Pass-Customer-Query",
    "Customization",
  ];

  const printableTicket = statusTickets.find((t) => t.project_id === viewTicketId);
  const [printTicket, setPrintTicket] = useState<TicketBifurcation | null>(null);

  const canPrintSkus =
    printableTicket &&
    printableTypes.includes(printableTicket.ticket_type) &&
    printableTicket.assigned_department === "Production";

  const openStatusDialogForTicket = (ticket: TicketBifurcation) => {
    setActiveTicketId(ticket.project_id);
    setActiveTicket(ticket);
    setOpenStatusDialog(true);
  };

  const ownerLookup = (id: number, allUsers: User[]) => {
    const user = allUsers.find((u) => u.id === id);
    if (user?.name) return user.name;
    if (user?.email) return user.email.split("@")[0];
    return `User#${id}`;
  };

  const handleUpdateStatus = async (ticketId: number, status: string) => {
    setStatusUpdating(ticketId);
    try {
      // 1. Prepare the request body
      const body: StatusUpdateBody = { status: status };

      // 2. Call the new API service method
      await TicketServices.updateTicketStatus(ticketId, body);

      // 3. Refresh the ticket list and clear state
      await onRefresh();
      setStatusUpdating(null);
      setNewStatus(null);
    } catch (error) {
      console.error(`❌ Error updating status for Ticket #${ticketId}`, error);
      setStatusUpdating(null); // Clear the loading state even on error
      alert(
        `Failed to update status: ${
          error instanceof Error ? error.message : "Unknown error"
        }`,
      );
    }
  };

  const handleUpdateRevisedDeadline = async (ticketId: number) => {
    const newDate = pendingDeadlines[ticketId];
    if (!newDate) return;

    // Parent Deadline Guard (Frontend check - only if not Global View)
    if (parentTicket.project_id !== 0) {
      const parentDeadline = toISODate(
        parentTicket.revised_deadline || parentTicket.deadline_date,
      );
      if (parentDeadline && newDate > parentDeadline) {
        toast.error(
          `Sub-ticket deadline (${newDate}) cannot be later than parent's deadline (${parentDeadline})`,
        );
        return;
      }
    }

    try {
      setDeadlineUpdating(ticketId);
      await TicketServices.updateRevisedDeadline(ticketId, {
        revised_deadline: newDate,
      });

      setStatusTickets((prev) =>
        prev.map((t) =>
          t.project_id === ticketId ? { ...t, revised_deadline: newDate } : t,
        ),
      );
      setPendingDeadlines((prev) => {
        const next = { ...prev };
        delete next[ticketId];
        return next;
      });
      toast.success("Deadline updated");
      if (onRefresh) await onRefresh();
    } catch (error: any) {
      console.error("Failed to update deadline", error);
      const errorMsg =
        error.body?.data?.message ||
        error.body?.message ||
        error.message ||
        "Update failed";
      toast.error(errorMsg);
    } finally {
      setDeadlineUpdating(null);
    }
  };

  const filteredTickets = React.useMemo(() => {
    const normalizedSearch = searchTerm.toLowerCase();

    let workingTickets = statusTickets.filter((ticket) => {
      if (!normalizedSearch) return true;

      const requester = ownerLookup(ticket.requester_id, allUsers).toLowerCase();
      const owner = ownerLookup(ticket.owner_id, allUsers).toLowerCase();
      const matchesSku = ticket.skus?.some((s) => {
        const product = allSkus.find((p) => p.id === s.sku_id);
        return product?.sku?.toLowerCase().includes(normalizedSearch);
      });

      return (
        ticket.project_name?.toLowerCase().includes(normalizedSearch) ||
        ticket.project_id.toString().includes(normalizedSearch) ||
        requester.includes(normalizedSearch) ||
        owner.includes(normalizedSearch) ||
        matchesSku
      );
    });

    const getStatus = (ticket: any) => ticket.status || ticket.state;

    if (!isClosedTab) {
      // ✅ BULK TAB
      if (activeFilter === "bulk") {
        workingTickets = workingTickets.filter(
          (ticket) =>
            openStatuses.includes(getStatus(ticket)) &&
            (ticket.ticket_type === "Bulk" || ticket.ticket_type === "Bulk-packing"),
        );
      }

      // ✅ INVENTORY TAB
      else if (activeFilter === "inventory") {
        const inventoryTypes = ["Inventory", "Pendency"];

        workingTickets = workingTickets.filter(
          (ticket) =>
            openStatuses.includes(getStatus(ticket)) &&
            inventoryTypes.includes(ticket.ticket_type),
        );
      }
      // ✅ PACKAGING TAB
      else if (activeFilter === "packaging") {
        workingTickets = workingTickets.filter(
          (ticket) =>
            openStatuses.includes(getStatus(ticket)) &&
            (ticket.ticket_type === "Packaging" || ticket.ticket_type === "Assembling"),
        );
      }

      // ✅ WAREHOUSE TAB
      else if (activeFilter === "warehouse") {
        workingTickets = workingTickets.filter(
          (ticket) =>
            openStatuses.includes(getStatus(ticket)) &&
            (ticket.ticket_type === "Bulk-Ond" ||
              ticket.ticket_type?.toLowerCase() === "bulk-ond"),
        );
      }

      // ✅ MARKETING TAB
      else if (activeFilter === "marketing") {
        const marketingTypes = ["NPD", "PMN", "Gate-Pass(GP Returnable)", "Customization", "Order"];

        workingTickets = workingTickets.filter(
          (ticket) =>
            openStatuses.includes(getStatus(ticket)) &&
            marketingTypes.includes(ticket.ticket_type),
        );
      } else if (activeFilter === "customer-query") {
        const marketingTypes = [
          "PMN-Customer-Query",
          "Customization-Customer-Query",
          "Gate-Pass-Customer-Query",
          "Order-Customer-Query",
          "NPD-Customer-Query",
        ];

        workingTickets = workingTickets.filter(
          (ticket) =>
            openStatuses.includes(getStatus(ticket)) &&
            marketingTypes.includes(ticket.ticket_type),
        );
      }

      // ✅ REPAIR & MAINTENANCE TAB
      else if (activeFilter === "repair-maintenance") {
        workingTickets = workingTickets.filter(
          (ticket) =>
            openStatuses.includes(getStatus(ticket)) &&
            ticket.ticket_type === "Repair-Maintenance",
        );
      }
    }

    // ✅ SORTING
    workingTickets.sort((a, b) => {
      const { field, order } = sortConfig;

      let comparison = 0;

      if (field === "project_id") {
        comparison = a.project_id - b.project_id;
      } else if (field === "deadline_date") {
        const deadlineA = a.deadline_date
          ? new Date(a.deadline_date).getTime()
          : Infinity;

        const deadlineB = b.deadline_date
          ? new Date(b.deadline_date).getTime()
          : Infinity;

        comparison = deadlineA - deadlineB;
      }

      return order === "asc" ? comparison : -comparison;
    });

    return workingTickets;
  }, [statusTickets, allUsers, allSkus, searchTerm, activeFilter, sortConfig]);

  const getSortIcon = (field: SortField) => {
    if (sortConfig.field !== field) return null;
    return <span className="ml-1">{sortConfig.order === "asc" ? "▲" : "▼"}</span>;
  };

  const handleSort = (field: SortField) => {
    let order: SortOrder = "asc";

    // If the current field is clicked again, toggle the order
    if (sortConfig.field === field && sortConfig.order === "asc") {
      order = "desc";
    }

    // Set the new configuration
    setSortConfig({ field, order });
  };

  const skuLookup = (id: number) => {
    const sku = allSkus.find((s) => s.id === id);
    return sku ? `${sku.sku} (${sku.unit_of_measure})` : `SKU#${id}`;
  };

  useEffect(() => {
    const load = async () => {
      try {
        const [skus, categories] = await Promise.all([
          ProductsService.getAllProducts(),
          ProductCategoriesService.getProductCategories(),
        ]);
        setAllSkus(skus);
        setAllCategories(categories || []);
      } catch (e) {
        console.error("Error loading SKUs", e);
      }
    };
    load();
  }, []);

  const calculateSkuMetrics = (skus: SkuQty[]) => {
    if (!Array.isArray(skus) || skus.length === 0)
      return { skuCount: 0, totalQty: 0 };
    const totalQty = skus.reduce((sum, s) => sum + (s.qty || 0), 0);
    return { skuCount: skus.length, totalQty };
  };

  const handleEditSkus = (ticket: TicketBifurcation) => {
    setSelectedTicketId(ticket.project_id);
    const arr = Array.isArray(ticket.skus)
      ? ticket.skus
      : ticket.sku_id
        ? [{ sku_id: ticket.sku_id, qty: ticket.qty || 0 }]
        : [];
    setEditingSkus(arr);
    setSkuDialogOpen(true);
  };

  const statusSave = async (ticketId: number, status: string, remarks?: string) => {
    const ticket = statusTickets.find((t) => t.project_id === ticketId);

    if (
      status === "Completed" &&
      ticket?.ticket_type === "Packaging" &&
      !ticket?.tally_voucher_no
    ) {
      throw new Error(
        "Tally Voucher Number is required before completing Packaging ticket",
      );
    }
    // API body includes remarks when status = Completed/Cancelled
    const body: any = { status };

    if (remarks) {
      body.status_remarks = remarks;
      console.log(body.status_remarks);
    }

    const res = await TicketServices.updateTicketStatus(ticketId, body);
    if (!res) {
      throw new Error("Status update failed");
    }
    // update local state here directly (no refresh)
    setStatusTickets((prev) =>
      prev.map((t) =>
        t.project_id === ticketId
          ? {
              ...t,
              status,
              remarks: remarks ?? t.remarks,
              // backend will set completion_date or start_date
              // but since we don't refresh - we mimic changes locally
              ...(status === "In-Progress" && !t.start_date
                ? { start_date: new Date().toISOString() }
                : {}),
              ...(["Completed", "Cancelled"].includes(status) && !t.completion_date
                ? { completion_date: new Date().toISOString() }
                : {}),
            }
          : t,
      ),
    );
  };

  const handleEditCompletionSkus = async (ticket: TicketBifurcation) => {
    try {
      const detailedTicket = await TicketServices.getTicketById(ticket.project_id);

      const initialData: SkuCompletionQty[] = detailedTicket.skus.map((s) => ({
        sku_id: s.sku_id,
        assigned_qty: s.qty,
        qty: s.completion_qty || 0,
        sent_qty: s.sent_qty || 0, // ✅ REQUIRED
        bin: s.bin ?? "",
        product_tally_voucher_no: s.product_tally_voucher_no,
        completion_history: s.completion_history,
      }));

      setSelectedCompletionTicketId(ticket.project_id);
      setEditingCompletionSkus(initialData);
      setInitialIsFinal(detailedTicket.is_final ?? null); // ✅ REQUIRED
      setCompletionDialogOpen(true);
    } catch (e) {
      console.error("Failed to load ticket", e);
      toast.error("Failed to load ticket details");
    }
  };

  const handleSaveCompletionSkus = async (payload: {
    is_final: boolean | null;
    tally_voucher_no?: string;
    completion_skus: SkuCompletionQty[];
  }) => {
    if (!selectedCompletionTicketId) return false;

    const selectedTicket = statusTickets.find(
      (t) => t.project_id === selectedCompletionTicketId,
    );

    if (selectedTicket?.ticket_type === "Assembling") {
      try {
        const res = await TicketServices.saveAssemblingBundleReceivedQty(
          selectedCompletionTicketId,
          {
            is_final: Boolean(payload.is_final),
            tally_voucher_no: payload.tally_voucher_no,
            completion_skus: payload.completion_skus.map((s) => ({
              sku_id: s.sku_id,
              qty: s.qty,
              received_qty: s.received_qty ?? 0,
              product_tally_voucher_no: s.product_tally_voucher_no ?? null,
            })),
          },
        );
        const data = res;
        toast.success(
          data.message ||
            (data.is_final
              ? "Bundle received qty saved. Ticket Completed."
              : "Bundle received qty saved. Ticket ready for next round."),
        );

        setStatusTickets((prev) =>
          prev.map((t) =>
            t.project_id === selectedCompletionTicketId
              ? {
                  ...t,
                  is_locked: data.is_locked,
                  status: data.status || (data.is_final ? "Completed" : t.status),
                  completion_date:
                    data.status === "Completed"
                      ? new Date().toISOString()
                      : t.completion_date,
                  skus: t.skus.map((sku) => {
                    const updated = (data.skus || []).find(
                      (s: any) => s.sku_id === sku.sku_id,
                    );
                    return updated
                      ? {
                          ...sku,
                          completion_qty: updated.completion_qty,
                          sent_qty: updated.sent_qty,
                          product_tally_voucher_no:
                            updated.product_tally_voucher_no ||
                            sku.product_tally_voucher_no,
                          completion_history:
                            updated.completion_history || sku.completion_history,
                        }
                      : sku;
                  }),
                }
              : t,
          ),
        );
        setCompletionDialogOpen(false);
        return true;
      } catch (error: any) {
        const backendData = error?.response?.data || error?.body || null;
        const inner = backendData?.data || backendData;
        toast.error(inner?.message || "Failed to save received qty");
        return false;
      }
    }

    try {
      const { is_final, completion_skus } = payload;
      const isLockEligible =
        [
          "Inventory",
          "Pendency",
          "Bulk",
          "PMN",
          "Order",
          "NPD",
          "NPD-Customer-Query",
          "Gate-Pass(GP Returnable)",
          "PMN-Customer-Query",
          "Order-Customer-Query",
          "Customization-Customer-Query",
          "Gate-Pass-Customer-Query",
          "Customization",
        ].includes(selectedTicket?.ticket_type || "") &&
        selectedTicket?.assigned_department === "Production";
      const isReceivedStage = completion_skus.some((s) => (s.sent_qty || 0) > 0);
      const shouldLock = isLockEligible && isReceivedStage && is_final !== null;

      await TicketServices.updateTicketCompletionSkus(
        selectedCompletionTicketId,
        { ...payload, is_final: is_final ?? false },
      );

      // 🔒 Update UI + lock ticket
      setStatusTickets((prev) =>
        prev.map((t) =>
          t.project_id === selectedCompletionTicketId
            ? {
                ...t,
                is_locked: shouldLock,
                skus: t.skus.map((sku) => {
                  const updated = completion_skus.find(
                    (x) => x.sku_id === sku.sku_id,
                  );
                  return updated
                    ? {
                        ...sku,
                        completion_qty: updated.qty,
                        received_qty: updated.received_qty,
                        bin: updated.bin ?? sku.bin,
                      }
                    : sku;
                }),
              }
            : t,
        ),
      );

      toast.success(`✅ SKUs updated for ticket #${selectedCompletionTicketId}`);

      // const selectedTicket = statusTickets.find(
      //   (t) => t.project_id === selectedCompletionTicketId,
      // );

      const printableTypes = [
        "Inventory",
        "Pendency",
        "Bulk",
        "PMN",
        "Order",
        "NPD",
        "NPD-Customer-Query",
        "Gate-Pass(GP Returnable)",
        "PMN-Customer-Query",
        "Order-Customer-Query",
        "Customization-Customer-Query",
        "Gate-Pass-Customer-Query",
        "Customization",
      ];
      const isPrintable =
        printableTypes.includes(selectedTicket?.ticket_type || "") &&
        selectedTicket?.assigned_department === "Production";

      if (isPrintable) {
        const itemsToPrint = completion_skus.filter(
          (v) => (v.received_qty || 0) > 0,
        );

        if (itemsToPrint.length > 0) {
          const printPayload = {
            sku: itemsToPrint.map((item) => {
              const product = allSkus.find((p) => p.id === item.sku_id);
              return product?.sku || `SKU-${item.sku_id}`;
            }),
            // Logic from Dialog: Use actual product MRP instead of 0
            price: itemsToPrint.map((item) => {
              const product = allSkus.find((p) => p.id === item.sku_id);
              return product?.mrp || 0;
            }),
            // Logic from Dialog: Prepend "Hair Drama Co." if not present
            productName: itemsToPrint.map((item) => {
              const product = allSkus.find((p) => p.id === item.sku_id);
              let name = product?.name || product?.sku || "N/A";
              if (
                !name.toLowerCase().includes("hdc") &&
                !name.toLowerCase().includes("hair drama")
              ) {
                name = "Hair Drama Co. " + name;
              }
              return name;
            }),
            barcode: itemsToPrint.map((item) => {
              const product = allSkus.find((p) => p.id === item.sku_id);
              // Note: Using product.barcode if it exists, otherwise fallback to SKU
              return product?.barcode || product?.sku || `SKU-${item.sku_id}`;
            }),
            // Logic from Dialog: Map to Category Code if possible
            category: itemsToPrint.map((item) => {
              const product = allSkus.find((p) => p.id === item.sku_id);
              const cat = allCategories.find((c) => c.id === product?.category); // This will crash if allCategories is undefined
              return cat?.code || "General";
            }),
            barcodetype: itemsToPrint.map(() => "general"),
            quantity: itemsToPrint.map((item) => item.received_qty),
          };

          const printResponse = await PrintLabelService.generateLabel(printPayload);
          PrintLabelService.openPdf(printResponse);
        }
      }
      setCompletionDialogOpen(false);
      return true;
    } catch (error: any) {
      console.error("❌ Error saving completion SKUs:", error);
      const errMsg =
        error?.body?.data?.message ||
        error?.body?.message ||
        error?.message ||
        "Failed to save or print labels";
      toast.error(errMsg);
      return false;
    }
  };

  const handleSaveSentSkus = async (payload) => {
    await TicketServices.updateTicketSentSkus(selectedCompletionTicketId, payload);

    setStatusTickets((prev) =>
      prev.map((t) =>
        t.project_id === selectedCompletionTicketId
          ? {
              ...t,
              skus: t.skus.map((s) => {
                const sent = payload.sent_skus.find((x) => x.sku_id === s.sku_id);
                return sent ? { ...s, sent_qty: sent.sent_qty } : s;
              }),
            }
          : t,
      ),
    );

    toast.success("Sent quantities saved");
  };

  const handleUnlockCompletionTicket = async (payload?: {
    sku_vouchers?: Array<{ sku_id: number; tally_voucher_no: string }>;
    tally_voucher_no?: string;
  }) => {
    if (!selectedCompletionTicketId) return;
    if (isUnlocking) return;

    const assemblingTicket = statusTickets.find(
      (t) => t.project_id === selectedCompletionTicketId,
    );
    if (assemblingTicket?.ticket_type === "Assembling") {
      try {
        setIsUnlocking(true);
        const res = await TicketServices.unlockAssemblingBundleQty(
          selectedCompletionTicketId,
          payload,
        );
        const updatedSkus = res?.data?.skus || [];
        const isCompleted = res?.data?.status === "Completed";

        setStatusTickets((prev) =>
          prev.map((t) => {
            if (t.project_id !== selectedCompletionTicketId) return t;

            return {
              ...t,
              is_locked: false,
              status: isCompleted ? "Completed" : t.status,
              completion_date: isCompleted
                ? new Date().toISOString()
                : t.completion_date,
              skus: t.skus.map((sku) => {
                const match = updatedSkus.find(
                  (u: any) => u.sku_id === sku.sku_id,
                );
                if (match) {
                  return {
                    ...sku,
                    sent_qty: 0,
                    product_tally_voucher_no:
                      match.product_tally_voucher_no ||
                      sku.product_tally_voucher_no,
                  };
                }
                return {
                  ...sku,
                  sent_qty: 0,
                };
              }),
            };
          }),
        );

        toast.success(
          isCompleted
            ? `🎉 Ticket #${selectedCompletionTicketId} marked as Completed!`
            : `🔓 Ticket #${selectedCompletionTicketId} unlocked for next round`,
        );
        setCompletionDialogOpen(false);
      } catch (error: any) {
        console.error("Unlock failed:", error);
        toast.error(
          error?.body?.data?.message ||
            error?.body?.message ||
            error?.message ||
            "Failed to unlock assembling ticket",
        );
      } finally {
        setIsUnlocking(false);
      }
      return;
    }

    try {
      setIsUnlocking(true);
      await TicketServices.unlockTicket(selectedCompletionTicketId);

      // 🔓 Update local state
      setStatusTickets((prev) =>
        prev.map((t) =>
          t.project_id === selectedCompletionTicketId
            ? { ...t, is_locked: false }
            : t,
        ),
      );

      toast.success(`🔓 Ticket #${selectedCompletionTicketId} unlocked`);

      // Close dialog so user reopens fresh
      setCompletionDialogOpen(false);
    } catch (error) {
      console.error("Unlock failed:", error);
      toast.error("Failed to unlock ticket");
    } finally {
      setIsUnlocking(false);
    }
  };
  const handleSaveSkus = async (values: SkuQty[]) => {
    if (!selectedTicketId) return;

    try {
      const res = await TicketServices.updateTicketSkus(selectedTicketId, values);

      const updatedSkus = res.data?.data?.skus ?? values;

      // update UI
      setStatusTickets((prev) =>
        prev.map((t) =>
          t.project_id === selectedTicketId ? { ...t, skus: updatedSkus } : t,
        ),
      );

      toast.success(`SKUs updated`);
      setSkuDialogOpen(false);
      return true;
    } catch (error: any) {
      console.log("sku error ", error);

      // 1. Get the actual data object from the backend
      const backendData = error?.response?.data || error?.body || null;

      // 2. If it has our special 'invalid_skus' list, pass the whole object as a string
      if (backendData?.data?.invalid_skus) {
        setSkuDialogError(JSON.stringify(backendData.data));
      }
      // 3. Otherwise, fall back to the standard message
      else {
        setSkuDialogError(backendData?.message || "Error saving SKUs");
      }
      return false;
    }
  };

  const headerTitle = isGlobalView ? "🌍 Global Sub-Ticket List" : `Sub-Tickets`;

  const createLink = isGlobalView
    ? "/project-house/add-ticket"
    : `/project-house/add-sub-ticket/${parentTicket.project_id}`;

  const handlePrintSkus = () => {
    if (!viewTicketId) return;
    if (!printTicket) return;

    const url = `${OpenAPI.BASE}/project/ticket/print-skus?project_id=${viewTicketId}`;
    window.open(url, "_blank");
  };
  const canPrint = Boolean(
    printTicket &&
      printableTypes.includes(printTicket.ticket_type) &&
      printTicket.assigned_department === "Production" &&
      printTicket.skus.some((s) => (s.sent_qty || 0) > 0),
  );

  return (
    <div className="p-6 bg-gradient-to-b from-gray-900 to-gray-950 text-gray-100 rounded-2xl shadow-2xl border border-gray-800">
      {/* Header */}
      <div className="flex justify-between items-center mb-6 border-b border-gray-700 pb-4">
        <h2 className="text-2xl font-bold text-white tracking-tight">
          {headerTitle}
        </h2>
        <Link href={createLink}>
          {/* <Button className="bg-gradient-to-r from-blue-600 to-purple-600 hover:from-blue-500 hover:to-purple-500 text-white font-semibold flex items-center gap-2">
            <PlusCircle size={18} />{" "}
            {isGlobalView ? "Add Ticket" : "Add Sub-Ticket"}
          </Button> */}
        </Link>
      </div>
      <div className="mb-6 flex space-x-3 border-b border-gray-200 dark:border-gray-700">
        {!isClosedTab && (
          <div className="flex space-x-3">
            {(
              [
                "Bulk",
                "Inventory",
                "Packaging",
                "WareHouse",
                "Marketing",
                "Customer-Query",
                "Repair-Maintenance",
              ] as const
            ).map((filter) => (
              <button
                key={filter}
                onClick={() =>
                  setActiveFilter(
                    filter.toLowerCase() as
                      | "bulk"
                      | "inventory"
                      | "packaging"
                      | "warehouse"
                      | "customer-query"
                      | "marketing"
                      | "repair-maintenance",
                  )
                }
                className={`
            py-2 px-4 text-sm font-medium transition-colors duration-200
            ${
              activeFilter === filter.toLowerCase()
                ? "border-b-2 border-blue-600 text-blue-600 dark:text-blue-400"
                : "text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200"
            }
          `}
              >
                {filter === "Packaging" ? "Packaging/Assembling" : filter === "WareHouse" ? "WareHouse" : filter.replace("-", " ")} Tickets
              </button>
            ))}
          </div>
        )}
        <div className="flex-grow"></div>
        <div className="text-sm text-gray-500 dark:text-gray-400 py-2">
          Total Tickets: {filteredTickets.length}
        </div>
      </div>

      {/* Stats */}
      <div className="mb-6 flex items-center gap-3 text-sm text-gray-400">
        <Package size={18} className="text-blue-400" />
        <span>Total Sub-Tickets: </span>
        <span className="font-semibold text-gray-100">{subTickets.length}</span>
      </div>

      {/* Table */}
      {filteredTickets.length === 0 ? (
        <div className="text-center py-12 text-gray-400 bg-gray-800/40 rounded-lg border border-gray-700">
          {isGlobalView
            ? "No sub-tickets found globally."
            : "No sub-tickets under this parent ticket yet."}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-gray-800 shadow-inner">
          <table className="min-w-full text-sm">
            <thead className="bg-gradient-to-r from-gray-800 to-gray-700 text-gray-200 uppercase tracking-wide text-xs">
              <tr>
                <th className="sticky left-0 z-20 bg-gray-800 px-6 py-3 text-left font-semibold shadow-[2px_0_5px_-2px_rgba(0,0,0,0.3)]">
                  Action
                </th>

                {/* ✅ SORTABLE ID HEADER */}
                <th
                  onClick={() => handleSort("project_id")}
                  className="sticky left-[80px] z-20 bg-gray-700 px-6 py-3 text-left font-semibold cursor-pointer hover:text-white shadow-[2px_0_5px_-2px_rgba(0,0,0,0.3)]"
                >
                  ID{" "}
                  {sortConfig.field === "project_id" &&
                    (sortConfig.order === "asc" ? "↑" : "↓")}
                </th>
                <th className="px-6 py-3 text-left font-semibold">Parent ID</th>

                <th className="px-6 py-3 text-left font-semibold">Project Name</th>
                <th
                  onClick={() => handleSort("deadline_date")}
                  className="px-6 py-3 text-left font-semibold cursor-pointer hover:text-white"
                >
                  Deadline{" "}
                  {sortConfig.field === "deadline_date" &&
                    (sortConfig.order === "asc" ? "↑" : "↓")}
                </th>
                <th className="px-6 py-3 text-left font-semibold">Requester</th>
                <th className="px-6 py-3 text-left font-semibold">Owner</th>
                <th className="px-6 py-3 text-left font-semibold">SKU Metrics</th>
                <th className="px-6 py-3 text-left font-semibold">SKU / Qty</th>
                <th className="px-6 py-3 text-left font-semibold">
                  Completion Qty
                </th>
                <th className="px-6 py-3 text-left font-semibold">Ticket Type</th>
                <th className="px-6 py-3 text-left font-semibold">Department</th>
                <th className="px-6 py-3 text-left font-semibold">Status</th>
                <th className="px-6 py-3 text-left font-semibold">Raised On</th>

                {activeFilter === "packaging" && (
                  <th className="px-6 py-3 text-left font-semibold">
                    Tally Voucher No
                  </th>
                )}

                <th className="px-6 py-3 text-left font-semibold">Remarks</th>
                <th className="px-6 py-3 text-left font-semibold">Start Date</th>
                <th className="px-6 py-3 text-left font-semibold">
                  Completion Date
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-800">
              {filteredTickets.map((ticket) => {
                const metrics = calculateSkuMetrics(ticket.skus);
                return (
                  <tr
                    key={ticket.project_id}
                    className="hover:bg-gray-800/60 transition-all duration-150"
                  >
                    <td className="sticky left-0 z-10 bg-gray-900 px-4 py-4 shadow-[2px_0_5px_-2px_rgba(0,0,0,0.3)]">
                      <div className="flex items-center gap-3">
                        <Link
                          href={`/project-house/sub_project/${ticket.project_id}`}
                          className="text-blue-400 hover:text-blue-300"
                          title="View"
                        >
                          <Eye size={18} />
                        </Link>
                        <button
                          onClick={() => openFollowOnDialog(ticket)}
                          title="Add Follow-up Remark"
                        >
                          <MessageSquare
                            size={18}
                            className="text-gray-400 hover:text-green-500 transition-colors"
                          />
                        </button>
                        <button
                          onClick={() => {
                            setSelectedLogs(ticket.activity_log || "");
                            setLogTicketId(ticket.project_id);
                            setLogDialogOpen(true);
                          }}
                          className={cn(
                            "transition-colors",
                            ticket.activity_log
                              ? "text-blue-500 hover:text-blue-400 font-bold"
                              : "text-gray-500 hover:text-blue-400",
                          )}
                          title="View Activity History"
                        >
                          <History size={18} />
                        </button>
                      </div>
                    </td>

                    <td className="sticky left-[80px] z-10 bg-gray-900 px-4 py-4 font-semibold text-blue-400 shadow-[2px_0_5px_-2px_rgba(0,0,0,0.3)]">
                      #{ticket.project_id}
                    </td>

                    <td className="px-4 py-4">
                      {ticket.parent_id ? (
                        <Link
                          href={`/project-house/sub_project/${ticket.parent_id}`}
                          className="text-gray-300 hover:underline"
                        >
                          #{ticket.parent_id}
                        </Link>
                      ) : (
                        "—"
                      )}
                    </td>

                    <td className="px-4 py-4 font-medium text-purple-400">
                      {ticket.project_name || "N/A"}
                    </td>

                    <td className="px-4 py-4 min-w-[200px]">
                      <div className="flex flex-col gap-1.5">
                        {/* Original Deadline */}
                        <div
                          className={cn(
                            "flex items-center gap-1.5 text-sm",
                            isOverdue(ticket.deadline_date, ticket.status)
                              ? "text-red-600 dark:text-red-400 font-bold"
                              : "text-gray-500 dark:text-gray-400",
                          )}
                        >
                          <span className="font-medium">
                            {formatDate(ticket.deadline_date)}
                          </span>
                        </div>

                        {/* Revised Deadline */}
                        <div className="relative group flex items-center min-h-[28px]">
                          {ticket.revised_deadline ||
                          pendingDeadlines[ticket.project_id] ? (
                            <div className="flex flex-col w-full">
                              {pendingDeadlines[ticket.project_id] ? (
                                <div className="flex flex-col gap-1.5">
                                  <input
                                    type="date"
                                    value={pendingDeadlines[ticket.project_id]}
                                    disabled={
                                      deadlineUpdating === ticket.project_id
                                    }
                                    className="w-full bg-gray-800 border border-gray-700 rounded px-2 py-1 text-sm outline-none focus:ring-1 focus:ring-blue-500"
                                    onChange={(e) =>
                                      setPendingDeadlines((prev) => ({
                                        ...prev,
                                        [ticket.project_id]: e.target.value,
                                      }))
                                    }
                                    autoFocus
                                  />
                                  <div className="flex gap-2">
                                    <button
                                      className="text-[10px] font-bold text-green-600 hover:text-green-700 uppercase"
                                      onClick={() =>
                                        handleUpdateRevisedDeadline(
                                          ticket.project_id,
                                        )
                                      }
                                      disabled={
                                        deadlineUpdating === ticket.project_id
                                      }
                                    >
                                      {deadlineUpdating === ticket.project_id
                                        ? "..."
                                        : "Save"}
                                    </button>
                                    <button
                                      className="text-[10px] font-bold text-gray-500 hover:text-gray-600 uppercase"
                                      onClick={() => {
                                        setPendingDeadlines((prev) => {
                                          const next = { ...prev };
                                          delete next[ticket.project_id];
                                          return next;
                                        });
                                      }}
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                </div>
                              ) : (
                                <div
                                  className={cn(
                                    "flex items-center gap-1.5 text-sm cursor-pointer group/item",
                                    isOverdue(
                                      ticket.revised_deadline,
                                      ticket.status,
                                    )
                                      ? "text-red-600 dark:text-red-400 font-bold"
                                      : "text-blue-600 dark:text-blue-400 font-medium",
                                  )}
                                  onClick={() =>
                                    setPendingDeadlines((prev) => ({
                                      ...prev,
                                      [ticket.project_id]: toISODate(
                                        ticket.revised_deadline,
                                      ),
                                    }))
                                  }
                                >
                                  <Calendar size={14} className="flex-shrink-0" />
                                  <span>{formatDate(ticket.revised_deadline)}</span>
                                  <Pencil
                                    size={12}
                                    className="opacity-0 group-hover:opacity-100 transition-opacity ml-auto text-gray-400"
                                  />
                                </div>
                              )}
                            </div>
                          ) : (
                            <button
                              onClick={() =>
                                setPendingDeadlines((prev) => ({
                                  ...prev,
                                  [ticket.project_id]: toISODate(
                                    ticket.deadline_date,
                                  ),
                                }))
                              }
                              className="flex items-center gap-1.5 text-[10px] font-bold text-gray-400 hover:text-blue-500 uppercase tracking-wider transition-all opacity-0 group-hover:opacity-100"
                            >
                              <PlusCircle size={14} />
                              Add Revised
                            </button>
                          )}
                        </div>
                      </div>
                    </td>

                    <td className="px-4 py-4">
                      {ownerLookup(ticket.requester_id, allUsers)}
                    </td>

                    <td className="px-4 py-4">
                      {ownerLookup(ticket.owner_id, allUsers)}
                    </td>

                    <td className="px-4 py-4">
                      {/* SKU Metrics */}
                      <div className="space-y-1">
                        <div className="flex justify-between text-xs">
                          <span>SKU Count:</span>
                          <span className="font-semibold text-gray-100">
                            {metrics.skuCount}
                          </span>
                        </div>
                        <div className="flex justify-between text-xs">
                          <span>Total Qty:</span>
                          <span className="font-semibold text-gray-100">
                            {metrics.totalQty}
                          </span>
                        </div>
                      </div>
                    </td>

                    {/* SKU / Qty */}
                    <td className="px-4 py-4">
                      <div className="space-y-1">
                        {ticket.skus.slice(0, 1).map((s, i) => (
                          <div
                            key={i}
                            className="flex justify-between items-center text-xs bg-gray-800/60 px-2 py-1 rounded-md"
                          >
                            <span className="truncate">{skuLookup(s.sku_id)}</span>
                            <span className="font-semibold">{s.qty}</span>
                          </div>
                        ))}
                        {ticket.skus.length > 1 && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              setViewSkus(ticket.skus);
                              setPrintTicket(ticket);
                              setViewTicketId(ticket.project_id);
                              setSkuViewDialogOpen(true);
                            }}
                            className="text-blue-400 hover:text-blue-300 text-xs h-7 px-2"
                          >
                            +{ticket.skus.length - 1} more
                          </Button>
                        )}
                        <button
                          onClick={() => handleEditSkus(ticket)}
                          className="flex items-center gap-1 text-yellow-400 hover:text-yellow-300 text-xs font-medium"
                        >
                          <Pencil size={12} /> Add Skus
                        </button>
                      </div>
                    </td>

                    <td className="px-4 py-4 text-sm align-top min-w-[200px] text-purple-700 dark:text-purple-400">
                      <div className="flex flex-col space-y-2">
                        {/* Find SKUs with completion_qty set and show the first one */}
                        {ticket.skus
                          .filter((s) => s.completion_qty && s.completion_qty > 0)
                          .slice(0, 1)
                          .map((s, i) => (
                            <div
                              key={i}
                              className="flex justify-between items-center rounded-md bg-purple-50/10 dark:bg-purple-900/20 px-2 py-1 text-xs font-medium border border-purple-200 dark:border-purple-800"
                            >
                              <span className="text-gray-700 dark:text-gray-200 truncate">
                                {skuLookup(s.sku_id)}
                              </span>
                              <span className="text-purple-700 dark:text-purple-300 font-bold">
                                {s.completion_qty}
                              </span>
                            </div>
                          ))}

                        {/* 👁 View more Completion SKUs button: THE CORRECTED LOGIC */}
                        {(() => {
                          // Calculate the total number of SKUs with a completion quantity > 0
                          const completedSkus = ticket.skus.filter(
                            (s) => s.completion_qty && s.completion_qty > 0,
                          );
                          const totalCompleted = completedSkus.length;

                          // Only show the "View more" button if there is more than 1 completed SKU
                          if (totalCompleted > 1) {
                            return (
                              <Button
                                size="sm"
                                variant="ghost"
                                className="text-purple-500 hover:text-purple-400 transition-all duration-150 text-xs h-7 px-2 self-start"
                                onClick={() => {
                                  // Map all completed SKUs for the view modal
                                  const completed = completedSkus.map((s) => ({
                                    sku_id: s.sku_id,
                                    qty: s.completion_qty || 0,
                                    assigned_qty: s.qty || 0, // Use s.qty as assigned_qty
                                  }));

                                  setViewCompletionSkus(completed);
                                  setViewCompletionTicketId(ticket.project_id);
                                  setCompletionViewDialogOpen(true);
                                }}
                              >
                                +{totalCompleted - 1} more
                              </Button>
                            );
                          }
                          return null;
                        })()}

                        {/* ✏️ Edit Completion Qty button */}
                        <button
                          onClick={() => handleEditCompletionSkus(ticket)}
                          className="flex items-center gap-1 text-purple-600 hover:text-purple-500 transition-all duration-150 text-xs font-medium self-start mt-1"
                        >
                          <Pencil size={14} /> Add Completion Qty
                          {ticket.is_locked && (
                            <span className="ml-1 inline-flex items-center gap-0.5 text-[10px] text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40 px-1.5 py-0.5 rounded border border-amber-200 dark:border-amber-800 font-semibold">
                              <Lock size={10} /> Locked
                            </span>
                          )}
                        </button>
                      </div>
                    </td>

                    

                    <td className="px-4 py-4 text-gray-300">
                      {ticket.ticket_type || "N/A"}
                    </td>

                    <td className="px-4 py-4 text-gray-300">
                      {ticket.assigned_department || "N/A"}
                    </td>

                    <td className="px-4 py-4 text-center">
                      <div
                        className={`
                          inline-flex items-center justify-center w-[150px] text-xs font-semibold rounded-full px-3 py-1.5 cursor-pointer border shadow-sm
                          ${
                            ticket.status === "Completed"
                              ? "bg-green-500/10 text-green-500 border border-green-400 hover:bg-green-500/20"
                              : ticket.status === "Accepted"
                                ? "bg-blue-500/10 text-blue-400 border border-blue-400 hover:bg-blue-500/20"
                                : ticket.status === "Cancelled"
                                  ? "bg-red-500/10 text-red-400 border border-red-400 hover:bg-red-500/20"
                                  : "bg-yellow-500/10 text-yellow-400 border border-yellow-400 hover:bg-yellow-500/20"
                          }
                        `}
                        onClick={() => openStatusDialogForTicket(ticket)}
                      >
                        {ticket.status}
                      </div>
                    </td>

                    <td className="px-4 py-4">{formatDate(ticket.created_at)}</td>

                    {activeFilter === "packaging" && (
                      <td className="px-4 py-4 min-w-[180px]">
                        {ticket.tally_voucher_no ? (
                          // 🔒 READ-ONLY once saved
                          <span className="text-sm font-semibold text-green-400">
                            {ticket.tally_voucher_no}
                          </span>
                        ) : (
                          // ✏️ EDITABLE only when empty
                          <input
                            type="text"
                            placeholder="Enter voucher no"
                            className="
          w-full px-2 py-1 text-sm rounded
          bg-gray-900 text-gray-100
          border border-gray-600
          focus:outline-none focus:ring-2 focus:ring-blue-500
        "
                            onKeyDown={async (e) => {
                              if (e.key !== "Enter") return;

                              const value = e.currentTarget.value.trim();
                              if (!value) {
                                toast.error("Voucher number cannot be empty");
                                return;
                              }

                              try {
                                await TicketServices.updateTallyVoucher(
                                  ticket.project_id,
                                  {
                                    tally_voucher_no: value,
                                  },
                                );

                                // 🔒 Lock it locally (NO refresh needed)
                                setStatusTickets((prev) =>
                                  prev.map((t) =>
                                    t.project_id === ticket.project_id
                                      ? { ...t, tally_voucher_no: value }
                                      : t,
                                  ),
                                );

                                toast.success("Tally voucher saved");
                              } catch (err) {
                                console.error(err);
                                toast.error("Failed to save voucher number");
                              }
                            }}
                          />
                        )}
                      </td>
                    )}

                    <td className="px-4 py-4 text-gray-400 dark:text-gray-400 text-sm max-w-[220px] align-top">
                      <div className="flex flex-col gap-1">
                        {/* Initial Remark Label */}
                        <p className="text-[10px] font-semibold text-gray-500 uppercase tracking-wider">
                          Remarks:
                        </p>

                        {ticket.remarks ? (
                          <div
                            className="group cursor-pointer hover:bg-gray-800/40 p-1 rounded transition-colors"
                            onClick={() => {
                              setViewRemarks(ticket.remarks);
                              setRemarksDialogOpen(true);
                            }}
                            title="Click to view full remarks"
                          >
                            <p className="line-clamp-2 text-sm italic leading-snug text-gray-400 dark:text-gray-300">
                              {ticket.remarks}
                            </p>
                            <span className="text-[10px] text-blue-400 opacity-0 group-hover:opacity-100 transition-opacity">
                              Click to expand
                            </span>
                          </div>
                        ) : (
                          <span className="text-sm text-gray-500 italic">
                            No remarks provided
                          </span>
                        )}

                        {/* Follow-on Remarks Preview */}
                        {ticket.follow_on_remarks && (
                          <div
                            className="mt-2 bg-blue-950/20 p-2 rounded border border-blue-900/40 cursor-pointer hover:bg-blue-900/30"
                            onClick={() => {
                              setViewRemarks(ticket.follow_on_remarks);
                              setRemarksDialogOpen(true);
                            }}
                          >
                            <p className="text-[10px] font-bold text-blue-400 uppercase">
                              Latest Update:
                            </p>
                            <p className="line-clamp-1 text-xs text-gray-400">
                              {ticket.follow_on_remarks}
                            </p>
                          </div>
                        )}
                      </div>
                    </td>

                    <td className="px-4 py-4">{formatDate(ticket.start_date)}</td>
                    <td className="px-4 py-4">
                      {formatDate(ticket.completion_date)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* View SKUs Modal */}
      <Dialog open={skuViewDialogOpen} onOpenChange={setSkuViewDialogOpen}>
        <DialogContent className="bg-gray-900 border border-gray-700 text-gray-100 rounded-xl">
          <DialogTitle className="text-lg font-semibold text-gray-100 mb-2">
            SKUs for Ticket #{viewTicketId}
          </DialogTitle>

          <div className="max-h-80 overflow-y-auto space-y-2 pr-1">
            {viewSkus.map((s, i) => {
              const productDetails = allSkus.find((sku) => sku.id === s.sku_id);
              const imageUrl = productDetails?.image_url;
              const hasImage = !!imageUrl;

              return (
                <div
                  key={i}
                  className="flex justify-between items-center bg-gray-800 px-3 py-2 rounded-md text-sm"
                >
                  <div className="flex items-center gap-3">
                    {hasImage ? (
                      <TooltipProvider>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <img
                              src={imageUrl}
                              alt={skuLookup(s.sku_id)}
                              className="w-8 h-8 rounded object-cover border border-gray-600 flex-shrink-0 cursor-zoom-in"
                            />
                          </TooltipTrigger>

                          <TooltipContent
                            side="right"
                            className="p-2 bg-gray-900 border border-gray-700 rounded-xl shadow-xl"
                          >
                            <img
                              src={imageUrl}
                              alt={skuLookup(s.sku_id)}
                              className="w-[450px] h-auto rounded object-contain"
                            />
                          </TooltipContent>
                        </Tooltip>
                      </TooltipProvider>
                    ) : (
                      <div className="w-8 h-8 rounded bg-gray-700 flex items-center justify-center text-gray-400 text-xs flex-shrink-0">
                        <svg
                          xmlns="http://www.w3.org/2000/svg"
                          width="16"
                          height="16"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          className="lucide lucide-package"
                        >
                          <path d="m7.5 4.27 9 5.15" />
                          <path d="m21 16-9 5.14L3 16" />
                          <path d="m3 7.73 9 5.15 9-5.15" />
                          <path d="M12 22V13.33" />
                        </svg>
                      </div>
                    )}

                    <span className="text-gray-100 truncate font-medium">
                      {skuLookup(s.sku_id)}
                    </span>
                  </div>

                  <span className="font-semibold text-white flex-shrink-0">
                    Qty: {s.qty}
                  </span>
                </div>
              );
            })}
          </div>

          <DialogFooter className="pt-4 flex gap-3">
            {canPrintSkus && (
              <Button
                onClick={handlePrintSkus}
                disabled={!canPrint}
                className={`flex-1 sm:flex-none ${
                  canPrint
                    ? "bg-blue-600 hover:bg-blue-700 text-white"
                    : "bg-gray-300 text-gray-600 cursor-not-allowed"
                }`}
              >
                {canPrint ? "Print SKUs" : "No sent SKUs to print"}
              </Button>
            )}
            <Button variant="secondary" onClick={() => setSkuViewDialogOpen(false)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={completionViewDialogOpen}
        onOpenChange={setCompletionViewDialogOpen}
      >
        <DialogContent className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl shadow-xl max-w-md">
          <DialogTitle className="text-base font-semibold text-purple-600 dark:text-purple-400 mb-2">
            Completed SKUs for Ticket #{viewCompletionTicketId}
            <span className="text-sm text-gray-500 dark:text-gray-400 ml-2">
              (Total: {viewCompletionSkus.length})
            </span>
          </DialogTitle>

          <div className="max-h-80 overflow-y-auto mt-3 space-y-2 pr-1">
            {viewCompletionSkus.map((s, i) => {
              const productDetails = allSkus.find((sku) => sku.id === s.sku_id);
              const imageUrl = productDetails?.image_url;
              const hasImage = !!imageUrl;

              return (
                <div
                  key={i}
                  className="flex justify-between items-center bg-purple-50/10 dark:bg-purple-900/20 px-3 py-1.5 rounded-md text-xs border border-purple-200 dark:border-purple-800"
                >
                  <div className="flex items-center gap-3">
                    {hasImage ? (
                      <TooltipProvider>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <img
                              src={imageUrl}
                              alt={skuLookup(s.sku_id)}
                              className="w-7 h-7 rounded object-cover border border-purple-400 dark:border-purple-500 cursor-zoom-in"
                            />
                          </TooltipTrigger>
                          <TooltipContent
                            side="right"
                            className="p-2 bg-gray-900 border border-gray-700 rounded-xl shadow-xl"
                          >
                            <img
                              src={imageUrl}
                              alt={skuLookup(s.sku_id)}
                              className="w-[450px] h-auto rounded object-contain"
                            />
                          </TooltipContent>
                        </Tooltip>
                      </TooltipProvider>
                    ) : (
                      <div className="w-7 h-7 rounded bg-gray-200 dark:bg-gray-700 flex items-center justify-center text-gray-500 dark:text-gray-400 text-xs flex-shrink-0">
                        <svg
                          xmlns="http://www.w3.org/2000/svg"
                          width="13"
                          height="13"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          className="lucide lucide-package"
                        >
                          <path d="m7.5 4.27 9 5.15" />
                          <path d="m21 16-9 5.14L3 16" />
                          <path d="m3 7.73 9 5.15 9-5.15" />
                          <path d="M12 22V13.33" />
                        </svg>
                      </div>
                    )}
                    <span className="text-gray-700 dark:text-gray-200 truncate font-medium">
                      {skuLookup(s.sku_id)}
                    </span>
                  </div>

                  <span className="text-purple-700 dark:text-purple-300 font-semibold">
                    {s.qty}
                  </span>
                </div>
              );
            })}
          </div>

          <DialogFooter className="pt-4">
            <Button
              variant="secondary"
              onClick={() => setCompletionViewDialogOpen(false)}
              className="w-full bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-800 dark:text-gray-100"
            >
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Full Remarks Modal */}
      <Dialog open={remarksDialogOpen} onOpenChange={setRemarksDialogOpen}>
        <DialogContent className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl shadow-xl max-w-lg">
          <DialogTitle className="text-base font-semibold text-blue-600 dark:text-blue-400 mb-2">
            Full Remarks
          </DialogTitle>
          <div className="max-h-[300px] overflow-y-auto bg-gray-50 dark:bg-gray-800 rounded-md p-4 text-sm text-gray-700 dark:text-gray-200 whitespace-pre-wrap">
            {viewRemarks}
          </div>
          <DialogFooter className="pt-4 flex justify-between">
            <Button
              variant="ghost"
              onClick={() => {
                navigator.clipboard.writeText(viewRemarks || "");
                toast.success("Copied to clipboard!");
              }}
              className="text-blue-600 dark:text-blue-400 hover:bg-gray-100 dark:hover:bg-gray-800"
            >
              Copy
            </Button>
            <Button
              variant="secondary"
              onClick={() => setRemarksDialogOpen(false)}
              className="bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-800 dark:text-gray-100"
            >
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <SkuQtyEditor
        open={skuDialogOpen}
        onClose={() => {
          setSkuDialogError(null); // clear error on close
          setSkuDialogOpen(false);
        }}
        allSkus={allSkus}
        initialValues={editingSkus}
        onSave={handleSaveSkus}
        errorMessage={skuDialogError} // ⬅ NEW PROP
      />
      {(() => {
        const selectedTicket = statusTickets.find(
          (t) => t.project_id === selectedCompletionTicketId,
        );
        const isCompletionTicket =
          selectedTicket?.ticket_type === "Inventory" ||
          selectedTicket?.ticket_type === "Pendency" ||
          selectedTicket?.ticket_type === "PMN" ||
          selectedTicket?.ticket_type === "Order" ||
          selectedTicket?.ticket_type === "Gate-Pass(GP Returnable)" ||
          selectedTicket?.ticket_type === "Gate-Pass-Customer-Query" ||
          selectedTicket?.ticket_type === "NPD" ||
          selectedTicket?.ticket_type === "NPD-Customer-Query" ||
          selectedTicket?.ticket_type === "PMN-Customer-Query" ||
          selectedTicket?.ticket_type === "Order-Customer-Query" ||
          selectedTicket?.ticket_type === "Customization-Customer-Query" ||
          selectedTicket?.ticket_type === "Customization";
        const isLocked = Boolean(selectedTicket?.is_locked);

        return (
          <SKUCompletionQtyEditor
            open={completionDialogOpen}
            onClose={() => setCompletionDialogOpen(false)}
            allSkus={allSkus}
            initialValues={editingCompletionSkus}
            initialIsFinal={initialIsFinal}
            onSave={handleSaveCompletionSkus}
            onUnlock={handleUnlockCompletionTicket}
            isUnlocking={isUnlocking}
            isCompletionTicket={isCompletionTicket}
            department={selectedTicket?.assigned_department} // Using your variable name
            ticketStatus={selectedTicket?.status}
            dialogTitle={`Add Completion Qty for Ticket #${selectedCompletionTicketId}`}
            onSaveSent={handleSaveSentSkus}
            ticketType={selectedTicket?.ticket_type}
            isLocked={isLocked}
            isComponentSheetDownloaded={Boolean(
              selectedTicket?.is_component_sheet_downloaded,
            )}
            isProductionIssueConfirmed={Boolean(
              selectedTicket?.is_production_issue_confirmed,
            )}
            tallyVoucherNo={selectedTicket?.tally_voucher_no}
          />
        );
      })()}
      <StatusDialog
        open={openStatusDialog}
        onOpenChange={setOpenStatusDialog}
        ticketId={activeTicketId!}
        currentStatus={activeTicket?.status as any}
        deadline_date={activeTicket?.deadline_date}
        completion_date={activeTicket?.completion_date}
        status_remarks={activeTicket?.status_remarks}
        onSave={statusSave}
      />

      {/* Activity Log Dialog */}
      <Dialog open={logDialogOpen} onOpenChange={setLogDialogOpen}>
        <DialogContent className="max-w-lg bg-white dark:bg-gray-900 rounded-xl overflow-hidden p-0 border-none shadow-2xl">
          <div className="bg-gradient-to-r from-blue-700 to-blue-600 px-6 py-5 flex items-center gap-4">
            <div className="p-2.5 bg-white/10 rounded-xl backdrop-blur-sm border border-white/10">
              <History className="w-6 h-6 text-white" />
            </div>
            <div>
              <DialogTitle className="text-white font-black text-xl tracking-tight uppercase">
                Ticket History
              </DialogTitle>
              <DialogDescription className="text-blue-100/70 text-[10px] font-bold uppercase tracking-widest">
                Activity Audit Log • #{logTicketId}
              </DialogDescription>
            </div>
          </div>

          <div className="max-h-[60vh] overflow-y-auto mt-2 p-6 custom-scrollbar">
            {selectedLogs ? (
              <div className="space-y-0 relative">
                {/* Visual Timeline Line */}
                <div className="absolute left-[11px] top-2 bottom-2 w-0.5 bg-gradient-to-b from-blue-500/30 via-gray-200 dark:via-gray-800 to-transparent" />

                {selectedLogs
                  .split("\n")
                  .filter(Boolean)
                  .reverse() // Latest first
                  .map((log: string, idx: number) => {
                    const match = log.match(/^\[(.*?)\]\s*(.*)$/);
                    const timestamp = match ? match[1] : "N/A";
                    const contentRaw = match ? match[2] : log;

                    // Separate content and "by user"
                    const contentMatch = contentRaw.match(/^(.*)\((by .*?)\)$/);
                    const content = contentMatch ? contentMatch[1] : contentRaw;
                    const byUser = contentMatch ? contentMatch[2] : "";

                    return (
                      <div
                        key={idx}
                        className="relative pl-10 pb-8 group last:pb-2"
                      >
                        {/* Timeline Dot */}
                        <div className="absolute left-0 top-1 w-6 h-6 rounded-lg bg-white dark:bg-gray-900 border-2 border-blue-500 shadow-sm flex items-center justify-center z-10 group-hover:scale-110 transition-transform duration-200">
                          <div className="w-1.5 h-1.5 rounded-full bg-blue-500" />
                        </div>

                        <div className="flex flex-col gap-1 bg-gray-50/50 dark:bg-gray-800/30 p-3 rounded-xl border border-transparent hover:border-blue-100 dark:hover:border-blue-900/30 hover:bg-blue-50/20 dark:hover:bg-blue-500/5 transition-all duration-200">
                          <div className="flex items-center justify-between gap-4">
                            <span className="text-[10px] font-black text-blue-600/60 dark:text-blue-400/50 uppercase tracking-tighter font-mono">
                              {(() => {
                                if (!timestamp || timestamp === "N/A") return "N/A";
                                try {
                                  const dateObj = new Date(timestamp);
                                  if (isNaN(dateObj.getTime())) return timestamp;
                                  return formatDistanceToNow(dateObj, {
                                    addSuffix: true,
                                  });
                                } catch {
                                  return timestamp;
                                }
                              })()}
                            </span>
                            {byUser && (
                              <span className="text-[9px] font-bold px-1.5 py-0.5 bg-gray-200 dark:bg-gray-700 text-gray-600 dark:text-gray-400 rounded uppercase tracking-widest leading-none">
                                {byUser.replace("by ", "")}
                              </span>
                            )}
                          </div>

                          <p className="text-sm font-bold text-gray-800 dark:text-gray-200 leading-tight">
                            {content.trim()}
                          </p>

                          <div className="flex items-center gap-1.5 opacity-0 group-hover:opacity-100 transition-opacity">
                            <Clock size={10} className="text-gray-400" />
                            <span className="text-[9px] text-gray-400 font-medium italic">
                              {timestamp}
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
              </div>
            ) : (
              <div className="py-20 flex flex-col items-center justify-center text-gray-400 gap-4 opacity-40">
                <div className="p-5 bg-gray-100 dark:bg-gray-800 rounded-3xl border-2 border-dashed border-gray-200 dark:border-gray-700">
                  <History className="w-12 h-12" />
                </div>
                <div className="text-center">
                  <p className="text-sm font-black uppercase tracking-widest italic">
                    No events recorded
                  </p>
                  <p className="text-xs">
                    Activity log for this ticket is currently empty.
                  </p>
                </div>
              </div>
            )}
          </div>

          <div className="p-4 bg-gray-50 dark:bg-gray-800/50 border-t border-gray-100 dark:border-gray-800 flex justify-end">
            <Button
              variant="ghost"
              className="font-black uppercase text-[10px] tracking-widest text-gray-500 hover:text-gray-900"
              onClick={() => setLogDialogOpen(false)}
            >
              Close History
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* ✳️ View All SKUs Modal (Sync to MFG plan) */}
      <Dialog open={skuViewDialogOpen} onOpenChange={setSkuViewDialogOpen}>
        <DialogContent className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl shadow-xl max-w-lg">
          {/* Header */}
          <DialogTitle className="text-lg font-semibold text-gray-900 dark:text-gray-100 flex items-center justify-between">
            <span>
              Ticket #{viewTicketId} SKUs
              <span className="ml-2 text-sm text-gray-500 font-normal">
                ({viewSkus.length})
              </span>
            </span>
            {viewSkus.length > 0 && (
              <button
                onClick={() => {
                  const allSelected = selectedSkuIds.length === viewSkus.length;
                  setSelectedSkuIds(allSelected ? [] : viewSkus.map((s) => s.sku_id));
                }}
                className="text-xs text-blue-600 dark:text-blue-400 hover:text-blue-500 dark:hover:text-blue-300 font-semibold"
              >
                {selectedSkuIds.length === viewSkus.length ? "Deselect All" : "Select All"}
              </button>
            )}
          </DialogTitle>

          {/* SKU LIST */}
          <div className="max-h-72 overflow-y-auto mt-3 space-y-2 pr-1">
            {viewSkus.map((s, i) => {
              const productDetails = allSkus.find((sku) => sku.id === s.sku_id);
              const imageUrl = productDetails?.image_url;

              return (
                <div
                  key={i}
                  className={`flex justify-between items-center bg-gray-50 dark:bg-gray-800 px-3 py-2 rounded-md text-xs border border-gray-200 dark:border-gray-700 transition-all duration-150 ${
                    selectedSkuIds.includes(s.sku_id)
                      ? "ring-1 ring-blue-500/50 bg-blue-50/10 dark:bg-blue-900/10 border-blue-200 dark:border-blue-800"
                      : "opacity-60"
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <input
                      type="checkbox"
                      checked={selectedSkuIds.includes(s.sku_id)}
                      onChange={(e) => {
                        const isChecked = e.target.checked;
                        setSelectedSkuIds((prev) =>
                          isChecked
                            ? [...prev, s.sku_id]
                            : prev.filter((id) => id !== s.sku_id)
                        );
                      }}
                      className="h-4 w-4 rounded border-gray-300 dark:border-gray-700 text-blue-600 focus:ring-blue-500 cursor-pointer"
                    />

                    {imageUrl ? (
                      <TooltipProvider>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <img
                              src={imageUrl}
                              alt={skuLookup(s.sku_id)}
                              className="w-8 h-8 rounded object-cover border cursor-zoom-in"
                            />
                          </TooltipTrigger>
                          <TooltipContent className="p-2 rounded-lg shadow-lg">
                            <img src={imageUrl} className="w-60 rounded" />
                          </TooltipContent>
                        </Tooltip>
                      </TooltipProvider>
                    ) : (
                      <div className="w-8 h-8 rounded bg-gray-200 dark:bg-gray-700 flex items-center justify-center text-xs">
                        📦
                      </div>
                    )}

                    <span className="text-gray-700 dark:text-gray-200 truncate font-medium">
                      {skuLookup(s.sku_id)}
                    </span>
                  </div>

                  <span className="text-gray-900 dark:text-white font-semibold">
                    Qty: {s.qty}
                  </span>
                </div>
              );
            })}
          </div>

          {/* PLAN ACTION SECTION */}
          <div className="mt-4 border-t pt-4 space-y-4">
            {/* Toggle */}
            <div className="flex gap-2">
              <button
                onClick={() => setMode("existing")}
                className={`flex-1 py-1.5 text-sm rounded-md ${
                  mode === "existing"
                    ? "bg-blue-600 text-white"
                    : "bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300"
                }`}
              >
                Existing Plan
              </button>

              <button
                onClick={() => setMode("new")}
                className={`flex-1 py-1.5 text-sm rounded-md ${
                  mode === "new"
                    ? "bg-blue-600 text-white"
                    : "bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300"
                }`}
              >
                New Plan
              </button>
            </div>

            {/* Existing Plan */}
            {mode === "existing" && (
              <div className="space-y-2">
                <label className="text-xs text-gray-500">Select Plan</label>
                <select
                  value={selectedPlanId || ""}
                  onChange={(e) => setSelectedPlanId(e.target.value)}
                  className="w-full border border-gray-300 dark:border-gray-700 rounded-md px-2 py-2 text-sm bg-white dark:bg-gray-900 text-gray-900 dark:text-white"
                >
                  <option value="">-- Select Plan --</option>
                  {plans.map((plan) => (
                    <option key={plan.id} value={plan.id}>
                      {plan.plan_name} ({plan.plan_month}/{plan.plan_year})
                    </option>
                  ))}
                </select>

                {selectedPlanId && (
                  <p className="text-xs text-green-500">
                    Will be added to selected plan
                  </p>
                )}
              </div>
            )}

            {/* New Plan */}
            {mode === "new" && (
              <div className="space-y-2">
                <label className="text-xs text-gray-500">Plan Name</label>
                <input
                  type="text"
                  value={newPlanName}
                  onChange={(e) => setNewPlanName(e.target.value)}
                  placeholder="Enter plan name"
                  className="w-full border border-gray-300 dark:border-gray-700 rounded-md px-2 py-2 text-sm bg-white dark:bg-gray-900 text-gray-900 dark:text-white"
                />
              </div>
            )}
          </div>

          {/* FOOTER */}
          <DialogFooter className="pt-3 flex flex-col sm:flex-row gap-2">
            {canPrintSkus && (
              <Button
                onClick={handlePrintSkus}
                disabled={!canPrint}
                className={`flex-1 ${
                  canPrint
                    ? "bg-blue-600 hover:bg-blue-700 text-white"
                    : "bg-gray-300 text-gray-600 cursor-not-allowed"
                }`}
              >
                Print
              </Button>
            )}

            <Button
              onClick={handleSkuSync}
              disabled={
                isSubmittingSkuSync ||
                selectedSkuIds.length === 0 ||
                (mode === "existing" && !selectedPlanId) ||
                (mode === "new" && !newPlanName)
              }
              className={`flex-1 ${
                isSubmittingSkuSync
                  ? "bg-gray-400"
                  : "bg-green-600 hover:bg-green-700 text-white"
              }`}
            >
              {isSubmittingSkuSync
                ? "Syncing..."
                : mode === "new"
                ? "Create & Sync"
                : "Sync"}
            </Button>

            <Button
              variant="secondary"
              onClick={() => setSkuViewDialogOpen(false)}
              className="flex-1 bg-gray-100 dark:bg-gray-800"
            >
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ✳️ Follow-on Remark Modal */}
      <Dialog open={followOnOpen} onOpenChange={setFollowOnOpen}>
        <DialogContent className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl shadow-xl max-w-md">
          <DialogTitle className="text-lg font-semibold text-gray-900 dark:text-gray-100">
            Add Follow-on Remark
            <p className="text-xs text-blue-500 mt-1">
              Ticket #{selectedTicket?.project_id || selectedTicket}
            </p>
          </DialogTitle>

          <div className="mt-4">
            <textarea
              className="w-full p-3 text-sm border rounded-lg bg-gray-50 dark:bg-gray-800 dark:border-gray-700 focus:ring-2 focus:ring-blue-500 outline-none min-h-[120px] text-gray-900 dark:text-white"
              placeholder="Enter your review or follow-up notes here..."
              value={newRemark}
              onChange={(e) => setNewRemark(e.target.value)}
            />
          </div>

          <DialogFooter className="mt-6 flex gap-3">
            <Button
              variant="secondary"
              onClick={() => setFollowOnOpen(false)}
              className="flex-1 bg-gray-100 dark:bg-gray-800"
            >
              Cancel
            </Button>
            <Button
              onClick={submitFollowOn}
              disabled={isSubmittingRemark || !newRemark.trim()}
              className="flex-1 bg-blue-600 hover:bg-blue-700 text-white"
            >
              {isSubmittingRemark ? "Saving..." : "Save Remark"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
