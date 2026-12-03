"use client";

import React, { useEffect, useState } from "react";
import useSearchStore from "@/stores/searchStore";
import { cn } from "@/lib/utils";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { TicketBifurcation } from "@/middleware/models/project-house/ticketBifurcation";
import { PrintLabelService } from "@/middleware/services/product-master/PrintLabelService";
import { User } from "@/middleware/models/User";
import {
  Pencil,
  Eye,
  MessageSquare,
  History,
  Clock,
  Calendar,
  PlusCircle,
  X,
  Lock,
  Unlock,
  BarChart3,
  Download,
  Search,
  AlertTriangle,
  CheckCircle2,
  Package,
  ArrowUpDown,
  Filter,
  Sparkles,
  Building2,
  Camera,
  Send,
  Loader2,
  Printer,
  Barcode,
  Tag,
  CheckSquare,
  Square,
} from "lucide-react";
import { toJpeg } from "html-to-image";
import { formatDistanceToNow } from "date-fns";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Tooltip,
  TooltipTrigger,
  TooltipContent,
  TooltipProvider,
} from "@/components/ui/tooltip";
import { Button } from "@/components/ui/button";
import SkuQtyEditor from "./SkuQtyEditor";
import SKUCompletionQtyEditor from "./skuCompletionqty";
import ExportSkuPriceDialog from "./ExportSkuPriceDialog";
import dynamic from "next/dynamic";
const BulkHamleysPoDialog = dynamic(
  () => import("./BulkHamleysPoDialog"),
  { ssr: false }
);
import { Product, ProductsService, ProductCategoriesService } from "@/middleware";
import { TicketServices } from "@/middleware/services/project-house/ticketServices";
import { ExportOrderServices } from "@/middleware/services/project-house/ExportOrderServices";
import { toast } from "sonner";
import { ProductCategory } from "@/middleware/models/product-master/ProductCategory";
import { set } from "date-fns";
import StatusDialog from "./statusDialog";
import { formatDateGlobal } from "../ui/GlobalDateFormat";

import { OpenAPI } from "@/middleware/core/OpenAPI";
import { ManufacturingPlanService } from "@/middleware/services/mfg_plan/mfg_plan_services";
import AssemblingComponentPanel from "./AssemblingComponentPanel";
import MissingBinDialog, { MissingBinSku } from "./MissingBinDialog";

interface SkuQty {
  sku_id: number;
  qty: number;
}

interface SkuCompletionQty {
  assigned_qty?: number;
  sku_id: number;
  qty: number; // This represents the completion_qty
  bin?: string;
  sent_qty?: number;
  received_qty?: number; // NEW
  product_tally_voucher_no?: string | null;
  // is_final?: boolean;
}

interface OpenManufacturingPlan {
  id: number;
  plan_name: string;
  plan_month: number;
  plan_year: number;
}

import type { TicketPagination } from "@/app/project-house/Tickets/page";

interface TicketPreviewProps {
  tickets: TicketBifurcation[];
  allUsers: User[];
  onRefresh: () => void;
  isClosedTab?: boolean;
  selectedLocation: string;
  onLocationChange: (loc: string) => void;
  /** Pagination metadata from the server (closed tab only) */
  pagination?: TicketPagination | null;
  currentPage?: number;
  perPage?: number;
  onPageChange?: (page: number) => void;
  onPerPageChange?: (perPage: number) => void;
  /** True while next page is being fetched from server */
  isFetchingPage?: boolean;
}
interface StatusUpdateBody {
  status: string;
}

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

type SortField = "project_id" | "deadline_date" | "none";
type SortOrder = "asc" | "desc";

const SkuThumbnail = ({
  src,
  alt,
}: {
  src?: string | null;
  alt: string;
}) => {
  const [error, setError] = useState(false);

  if (!src || error) {
    return (
      <div className="w-10 h-10 rounded-lg bg-gray-100 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 flex items-center justify-center text-gray-400 flex-shrink-0">
        <Package className="w-5 h-5 text-gray-400" />
      </div>
    );
  }

  return (
    <TooltipProvider delayDuration={150}>
      <Tooltip>
        <TooltipTrigger asChild>
          <img
            src={src}
            alt={alt}
            onError={() => setError(true)}
            className="w-10 h-10 rounded-lg object-cover border border-gray-200 dark:border-gray-700 flex-shrink-0 cursor-zoom-in bg-white dark:bg-gray-800"
          />
        </TooltipTrigger>
        <TooltipContent
          side="right"
          className="p-2 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-750 rounded-xl shadow-2xl z-50"
        >
          <div className="flex flex-col items-center gap-1.5 max-w-[280px]">
            <img
              src={src}
              alt={alt}
              onError={() => setError(true)}
              className="w-56 h-56 rounded-lg object-contain bg-white dark:bg-gray-950"
            />
            <span className="text-xs font-semibold text-gray-700 dark:text-gray-300 text-center truncate w-full">
              {alt}
            </span>
          </div>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
};

export default function TicketPreview({
  tickets,
  allUsers,
  onRefresh,
  isClosedTab = false,
  selectedLocation,
  onLocationChange,
  pagination = null,
  currentPage = 1,
  perPage = 25,
  onPageChange,
  onPerPageChange,
  isFetchingPage = false,
}: TicketPreviewProps) {
  const [allSkus, setAllSkus] = useState<Product[]>([]);
  const [assemblingSkus, setAssemblingSkus] = useState<Product[]>([]);
  const [allCategories, setAllCategories] = useState<ProductCategory[]>([]);
  const [skuDialogOpen, setSkuDialogOpen] = useState(false);
  const [editingSkus, setEditingSkus] = useState<SkuQty[]>([]);
  const [skuDialogSkus, setSkuDialogSkus] = useState<Product[]>([]);
  const [selectedTicketId, setSelectedTicketId] = useState<number | null>(null);

  const searchParams = useSearchParams();
  const initialTab = (searchParams.get("tab")?.toLowerCase() as any) || "bulk";
  const searchId = searchParams.get("id");
  const setSearchTerm = useSearchStore((state) => state.setSearchTerm);

  useEffect(() => {
    if (searchId) {
      setSearchTerm(searchId);
    }
  }, [searchId, setSearchTerm]);

  // ✅ New state for "View All SKUs" modal
  const [skuViewDialogOpen, setSkuViewDialogOpen] = useState(false);
  const [viewSkus, setViewSkus] = useState<SkuQty[]>([]);
  const [viewTicketId, setViewTicketId] = useState<number | null>(null);
  const [selectedSkuIds, setSelectedSkuIds] = useState<number[]>([]);
  const [skuSearchTerm, setSkuSearchTerm] = useState("");
  const [isPrintingLabels, setIsPrintingLabels] = useState<"ean" | "general" | "sample" | null>(null);
  const [bulkHamleysDialogOpen, setBulkHamleysDialogOpen] = useState(false);

  // ✅ Assembling (WH-Packaging) component deduction sheet flow
  const [assemblingDownloading, setAssemblingDownloading] = useState(false);
  const [missingBinDialogOpen, setMissingBinDialogOpen] = useState(false);
  const [missingBinSkus, setMissingBinSkus] = useState<MissingBinSku[]>([]);
  const [missingBinValues, setMissingBinValues] = useState<Record<number, string>>(
    {},
  );
  const [missingBinSubmitting, setMissingBinSubmitting] = useState(false);
  const [confirmingProductionIssue, setConfirmingProductionIssue] = useState(false);

  // ✅ Assembling bundle received-qty (Vinculum-up) flow
  const [bundleQtyMissingBinDialogOpen, setBundleQtyMissingBinDialogOpen] =
    useState(false);
  const [bundleQtyMissingBinSkus, setBundleQtyMissingBinSkus] = useState<
    MissingBinSku[]
  >([]);
  const [bundleQtyMissingBinValues, setBundleQtyMissingBinValues] = useState<
    Record<number, string>
  >({});
  const [bundleQtyMissingBinSubmitting, setBundleQtyMissingBinSubmitting] =
    useState(false);
  const [pendingBundleQtyPayload, setPendingBundleQtyPayload] = useState<{
    is_final: boolean;
    tally_voucher_no?: string;
    completion_skus: {
      sku_id: number;
      qty: number;
      received_qty: number;
      product_tally_voucher_no?: string | null;
    }[];
  } | null>(null);

  const [statusUpdating, setStatusUpdating] = useState<number | null>(null);
  const [newStatus, setNewStatus] = useState<string | null>(null);

  // mfg plan states and all ../

  const [mode, setMode] = useState("existing"); // "existing" | "new"
  const [plans, setPlans] = useState<OpenManufacturingPlan[]>([]);
  const [selectedPlanId, setSelectedPlanId] = useState<number | null>(null);

  const [newPlanName, setNewPlanName] = useState("");

  useEffect(() => {
    if (skuViewDialogOpen) {
      setSelectedSkuIds(viewSkus.map((s) => s.sku_id));
      setSkuSearchTerm("");
    }
  }, [skuViewDialogOpen, viewSkus]);

  useEffect(() => {
    if (skuViewDialogOpen) {
      ManufacturingPlanService.listOpenPlans().then(setPlans);
    }
  }, [skuViewDialogOpen]);

  useEffect(() => {
    setStatusTickets(tickets);
  }, [tickets]);

  const buildItemsPayload = () => {
    return viewSkus.map((s) => ({
      sku_id: s.sku_id,
      qty: s.qty,
      ticket_id: viewTicketId, // IMPORTANT (your backend supports this)
    }));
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

    setIsSubmitting(true);

    try {
      const currentTicket = tickets.find((t) => t.project_id === viewTicketId);
      const ticketLocation = currentTicket?.location;

      const payload = {
        plan_name: mode === "new" ? newPlanName : "",
        plan_month: new Date().getMonth() + 1,
        plan_year: new Date().getFullYear(),
        location: ticketLocation,
        items: selectedSkusToSync.map((s) => ({
          sku_id: s.sku_id,
          qty: s.qty,
          ticket_id: viewTicketId,
          remark: `Synced from Ticket #${viewTicketId}`,
        })),
      };

      if (mode === "new") {
        // ✅ Create new plan
        await ManufacturingPlanService.createPlan(payload);
      } else {
        // ✅ Add to existing plan
        await ManufacturingPlanService.updatePlanItems(
          Number(selectedPlanId),
          payload
        );
      }

      toast.success("SKUs successfully synced to plan");
      setSkuViewDialogOpen(false);

      // Reset inputs on success
      setNewPlanName("");
      setSelectedPlanId(null);
    } catch (e) {
      console.error("Sync Error:", e);
      toast.error("Sync failed");
    } finally {
      setIsSubmitting(false);
    }
  };

  // ---------------------------------------------------------------------
  // Assembling (WH-Packaging) component deduction sheet flow
  // ---------------------------------------------------------------------
  const triggerBase64Download = (base64Data: string, filename: string) => {
    const byteChars = atob(base64Data);
    const byteNumbers = new Array(byteChars.length);
    for (let i = 0; i < byteChars.length; i++) {
      byteNumbers[i] = byteChars.charCodeAt(i);
    }
    const byteArray = new Uint8Array(byteNumbers);
    const blob = new Blob([byteArray], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.URL.revokeObjectURL(url);
  };

  const applyAssemblingTicketPatch = (
    ticketId: number,
    patch: Partial<TicketBifurcation>,
  ) => {
    // Update the UI and lock the ticket after the save succeeds.
    setStatusTickets((prev) =>
      prev.map((t) => (t.project_id === ticketId ? { ...t, ...patch } : t)),
    );
    setPrintTicket((prev) =>
      prev && prev.project_id === ticketId ? { ...prev, ...patch } : prev,
    );
  };

  const handleDownloadDeductionSheet = async (
    ticketId: number,
    binOverrides?: Record<number, string>,
  ) => {
    if (assemblingDownloading || missingBinSubmitting) return;

    if (binOverrides) setMissingBinSubmitting(true);
    else setAssemblingDownloading(true);

    try {
      const res = await TicketServices.downloadAssemblingDeductionSheet(
        ticketId,
        binOverrides,
      );
      const payload = res;

      triggerBase64Download(payload.file_base64, payload.filename);
      toast.success("Component deduction sheet downloaded and notifications sent.");

      applyAssemblingTicketPatch(ticketId, {
        is_component_sheet_downloaded: payload.is_component_sheet_downloaded,
        component_sheet_downloaded_at: payload.component_sheet_downloaded_at,
        is_production_issue_confirmed: payload.is_production_issue_confirmed,
        production_issue_confirmed_at: payload.production_issue_confirmed_at,
      });

      setMissingBinDialogOpen(false);
      setMissingBinSkus([]);
      setMissingBinValues({});
    } catch (error: any) {
      const backendData = error?.response?.data || error?.body || null;
      const inner = backendData?.data || backendData;
      const missing = inner?.missing_bin_skus;

      if (Array.isArray(missing) && missing.length > 0) {
        setMissingBinSkus(missing);
        setMissingBinValues((prev) => {
          const next = { ...prev };
          missing.forEach((m: MissingBinSku) => {
            if (!(m.sku_id in next)) next[m.sku_id] = "";
          });
          return next;
        });
        setMissingBinDialogOpen(true);
      } else {
        toast.error(
          inner?.message || "Failed to download the component deduction sheet",
        );
      }
    } finally {
      setAssemblingDownloading(false);
      setMissingBinSubmitting(false);
    }
  };

  const handleMissingBinSubmit = async () => {
    if (!viewTicketId) return;

    for (const s of missingBinSkus) {
      if (!(missingBinValues[s.sku_id] || "").trim()) {
        toast.error(`Please enter a bin for ${s.sku}`);
        return;
      }
    }

    const overrides: Record<number, string> = {};
    missingBinSkus.forEach((s) => {
      overrides[s.sku_id] = missingBinValues[s.sku_id].trim();
    });

    await handleDownloadDeductionSheet(viewTicketId, overrides);
  };

  const handleConfirmProductionIssue = async () => {
    if (!viewTicketId || confirmingProductionIssue) return;
    setConfirmingProductionIssue(true);
    try {
      const res =
        await TicketServices.confirmAssemblingProductionIssue(viewTicketId);
      const payload = res;
      toast.success("Production issue confirmed.");
      applyAssemblingTicketPatch(viewTicketId, {
        is_production_issue_confirmed: payload.is_production_issue_confirmed,
        production_issue_confirmed_at: payload.production_issue_confirmed_at,
      });
    } catch (error: any) {
      const backendData = error?.response?.data || error?.body || null;
      const inner = backendData?.data || backendData;
      toast.error(inner?.message || "Failed to confirm production issue");
    } finally {
      setConfirmingProductionIssue(false);
    }
  };

  const [activeFilter, setActiveFilter] = useState<
    | "bulk"
    | "inventory"
    | "packaging"
    | "warehouse"
    | "All"
    | "marketing"
    | "customer-query"
    | "repair-maintenance"
  >(initialTab);

  const openStatuses = ["Accepted", "Raised"];
  const closedStatuses = ["Completed", "Cancelled"];
  const [isUnlocking, setIsUnlocking] = useState(false);

  const [editingStartId, setEditingStartId] = useState<number | null>(null);
  const [manualDate, setManualDate] = useState("");

  // Inline editing for project_name & remarks
  const [editingProjectNameId, setEditingProjectNameId] = useState<number | null>(null);
  const [editingProjectNameValue, setEditingProjectNameValue] = useState("");
  const [savingProjectNameId, setSavingProjectNameId] = useState<number | null>(null);

  const [editingRemarksId, setEditingRemarksId] = useState<number | null>(null);
  const [editingRemarksValue, setEditingRemarksValue] = useState("");
  const [savingRemarksId, setSavingRemarksId] = useState<number | null>(null);

  const [sortConfig, setSortConfig] = useState<{
    field: SortField;
    order: SortOrder;
  }>({
    field: "deadline_date", // Default sort
    order: "asc",
  });

  const [completionDialogOpen, setCompletionDialogOpen] = useState(false);
  const [editingCompletionSkus, setEditingCompletionSkus] = useState<
    SkuCompletionQty[]
  >([]);
  const [selectedCompletionTicketId, setSelectedCompletionTicketId] = useState<
    number | null
  >(null);
  const [initialIsFinal, setInitialIsFinal] = useState<boolean | null>(null);

  // 🌟 NEW STATE for "View All Completion SKUs" modal (similar to skuViewDialogOpen)
  const [completionViewDialogOpen, setCompletionViewDialogOpen] = useState(false);
  const [viewCompletionSkus, setViewCompletionSkus] = useState<SkuCompletionQty[]>(
    [],
  );
  const [viewCompletionTicketId, setViewCompletionTicketId] = useState<
    number | null
  >(null);

  const [remarksDialogOpen, setRemarksDialogOpen] = useState(false);
  const [viewRemarks, setViewRemarks] = useState<string | null>(null);

  // follow_on_remarks
  const [followOnOpen, setFollowOnOpen] = useState(false);
  const [newRemark, setNewRemark] = useState("");
  const [selectedTicket, setSelectedTicket] = useState<any>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [openStatusDialog, setOpenStatusDialog] = useState(false);
  const [activeTicketId, setActiveTicketId] = useState<number | null>(null);
  const [activeTicket, setActiveTicket] = useState<TicketBifurcation | null>(null);
  const [statusTickets, setStatusTickets] = useState<TicketBifurcation[]>(tickets);
  const [voucherDrafts, setVoucherDrafts] = useState<Record<number, string>>({});
  const showPackagingVoucherColumn = activeFilter === "packaging";

  const [logDialogOpen, setLogDialogOpen] = useState(false);
  const [selectedLogs, setSelectedLogs] = useState<string | null>(null);

  // ✅ WareHouse SKU Deadline Planning Dashboard (Executive Matrix)
  const [whDashOpen, setWhDashOpen] = useState(false);
  const [whSearchQuery, setWhSearchQuery] = useState("");
  const [whSortBy, setWhSortBy] = useState<"qty" | "sku">("qty");
  const [whFilterView, setWhFilterView] = useState<"all" | "overdue" | "today" | "upcoming">("all");
  const [isCapturingMatrix, setIsCapturingMatrix] = useState(false);
  const matrixContainerRef = React.useRef<HTMLDivElement>(null);

  // ✅ Bulk Channel SKU Planning Matrix (Blinkit / Amazon / Swiggy etc.)
  const [bulkMatrixOpen, setBulkMatrixOpen] = useState(false);
  const [bulkMatrixSearch, setBulkMatrixSearch] = useState("");
  const [bulkMatrixSortBy, setBulkMatrixSortBy] = useState<"qty" | "sku">("qty");
  const [bulkMatrixFilterView, setBulkMatrixFilterView] = useState<"all" | "overdue" | "today" | "upcoming">("all");
  const [bulkMatrixChannel, setBulkMatrixChannel] = useState<string>("all");
  const bulkMatrixContainerRef = React.useRef<HTMLDivElement>(null);
  const [logTicketId, setLogTicketId] = useState<number | null>(null);

  const [deadlineUpdating, setDeadlineUpdating] = useState<number | null>(null);
  const [pendingDeadlines, setPendingDeadlines] = useState<Record<number, string>>(
    {},
  );

  const [skuDialogError, setSkuDialogError] = useState<string | null>(null);

  // ✅ Export SKU Price Dialog state
  const [exportPriceDialogOpen, setExportPriceDialogOpen] = useState(false);
  const [exportPriceSkus, setExportPriceSkus] = useState<
    { sku_id: number; qty: number }[]
  >([]);
  const [exportPriceTicketId, setExportPriceTicketId] = useState<number | null>(
    null,
  );
  const [exportPriceCurrency, setExportPriceCurrency] = useState<string>("$");
  const [existingExportItems, setExistingExportItems] = useState<
    { sku_id: number; qty: number; price: number }[]
  >([]);
  const [existingCourierCharges, setExistingCourierCharges] = useState<number>(0);
  const [exportPriceLoading, setExportPriceLoading] = useState(false);

  const printableTypes = [
    "Inventory",
    "Pendency",
    "Bulk",
    "PMN",
    "PMN-Customer-Query",
    "Customization",
  ];
  const [printTicket, setPrintTicket] = useState<TicketBifurcation | null>(null);

  const printableTicket = statusTickets.find((t) => t.project_id === viewTicketId);

  const canPrintSkus =
    printableTicket &&
    printableTypes.includes(printableTicket.ticket_type) &&
    printableTicket.assigned_department === "Production";

  // Assembling tickets don't use the Mfg-plan sync flow (multi-select + plan
  // fields) — they'll get a dedicated "download component deduction sheet"
  // action instead.
  const isAssemblingViewTicket = printTicket?.ticket_type === "Assembling";

  const openStatusDialogForTicket = (ticket: TicketBifurcation) => {
    setActiveTicketId(ticket.project_id);
    setActiveTicket(ticket);
    setOpenStatusDialog(true);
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

              ...(status === "Accepted" && !t.start_date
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

  const handleUpdateRevisedDeadline = async (ticketId: number) => {
    const newDate = pendingDeadlines[ticketId];
    if (!newDate) return;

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
    } catch (error) {
      console.error("Failed to update deadline", error);
      toast.error("Update failed");
    } finally {
      setDeadlineUpdating(null);
    }
  };

  const skuLookup = (id: number) => {
    const sku = allSkus.find((s) => s.id === id);
    return sku ? `${sku.sku} (${sku.unit_of_measure})` : `SKU#${id}`;
  };

  const ownerLookup = (id: number, allUsers: User[]) => {
    const user = allUsers.find((u) => u.id === id);

    if (user?.name) {
      return user.name;
    }

    if (user?.email) {
      // Split the email at the '@' symbol and return the first part (the name)
      return user.email.split("@")[0];
    }

    return `User#${id}`;
  };

  const calculateSkuMetrics = (skus: SkuQty[]) => {
    if (!Array.isArray(skus) || skus.length === 0) {
      return {
        skuCount: 0,
        totalQty: 0,
      };
    }

    const totalQty = skus.reduce((sum, s) => sum + (s.qty || 0), 0);
    const skuCount = skus.length; // Since 'skus' is an array of unique sku_id/qty pairs

    return {
      skuCount,
      totalQty,
    };
  };

  const handleEditCompletionSkus = async (ticket: TicketBifurcation) => {
    try {
      // 1. Fetch the LATEST detailed data for the ticket
      // This is crucial to get the current state of completion_qty
      const response = await TicketServices.getTicketById(ticket.project_id);
      const detailedTicket = response; // Assuming response structure

      console.log(
        "✅ Fetched detailed ticket for completion SKUs:",
        detailedTicket,
      );

      // 2. Map the data structure for the editor dialog
      // We use the 'completion_skus' array fetched by the backend GET route
      // We use the requested SKUs to populate the editor with all possible SKUs,
      // then pre-fill the 'qty' with the completion_qty if available.

      // Use the main SKUs list to ensure all items are present in the editor
      const initialCompletionData: SkuCompletionQty[] = detailedTicket.skus.map(
        (s) => ({
          sku_id: s.sku_id,
          assigned_qty: s.qty || 0,
          qty: s.completion_qty || 0,
          sent_qty: s.sent_qty || 0,
          bin: s.bin ?? "",
          product_tally_voucher_no: s.product_tally_voucher_no,
          completion_history: s.completion_history,
        }),
      );

      // 3. Set the state and open the dialog
      setSelectedCompletionTicketId(ticket.project_id);
      setInitialIsFinal(detailedTicket.is_final);
      setEditingCompletionSkus(initialCompletionData);
      setCompletionDialogOpen(true);
    } catch (error) {
      console.error("❌ Error fetching ticket details for completion:", error);
      alert(
        `Failed to load completion SKUs: ${
          error instanceof Error ? error.message : "Unknown error"
        }`,
      );
    }
  };

  // ---------------------------------------------------------------------
  // Assembling — bundle received qty (Vinculum-up sheet) flow
  // ---------------------------------------------------------------------
  const saveBundleReceivedQty = async (
    payload: {
      is_final: boolean;
      tally_voucher_no?: string;
      completion_skus: {
        sku_id: number;
        qty: number;
        received_qty: number;
        product_tally_voucher_no?: string | null;
      }[];
    },
    binOverrides?: Record<number, string>,
  ) => {
    if (!selectedCompletionTicketId) return false;

    try {
      const res = await TicketServices.saveAssemblingBundleReceivedQty(
        selectedCompletionTicketId,
        { ...payload, bin_overrides: binOverrides },
      );
      const data = res;

      triggerBase64Download(data.file_base64, data.filename);
      toast.success(
        data.message ||
          (data.is_final
            ? "Bundle inventory-increase sheet generated. Ticket Completed."
            : "Bundle inventory-increase sheet generated. Ticket ready for next round."),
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

      setBundleQtyMissingBinDialogOpen(false);
      setBundleQtyMissingBinSkus([]);
      setBundleQtyMissingBinValues({});
      setPendingBundleQtyPayload(null);
      setCompletionDialogOpen(false);
      return true;
    } catch (error: any) {
      const backendData = error?.response?.data || error?.body || null;
      const inner = backendData?.data || backendData;
      const missing = inner?.missing_bin_skus;

      if (Array.isArray(missing) && missing.length > 0) {
        setBundleQtyMissingBinSkus(missing);
        setBundleQtyMissingBinValues((prev) => {
          const next = { ...prev };
          missing.forEach((m: MissingBinSku) => {
            if (!(m.sku_id in next)) next[m.sku_id] = "";
          });
          return next;
        });
        setPendingBundleQtyPayload(payload);
        setBundleQtyMissingBinDialogOpen(true);
      } else {
        toast.error(inner?.message || "Failed to save received qty");
      }
      return false;
    }
  };

  const handleBundleQtyMissingBinSubmit = async () => {
    if (!pendingBundleQtyPayload) return;

    for (const s of bundleQtyMissingBinSkus) {
      if (!(bundleQtyMissingBinValues[s.sku_id] || "").trim()) {
        toast.error(`Please enter a bin for ${s.sku}`);
        return;
      }
    }

    const overrides: Record<number, string> = {};
    bundleQtyMissingBinSkus.forEach((s) => {
      overrides[s.sku_id] = bundleQtyMissingBinValues[s.sku_id].trim();
    });

    setBundleQtyMissingBinSubmitting(true);
    try {
      await saveBundleReceivedQty(pendingBundleQtyPayload, overrides);
    } finally {
      setBundleQtyMissingBinSubmitting(false);
    }
  };

  const handleSaveCompletionSkus = async (payload: {
    is_final: boolean | null;
    tally_voucher_no?: string;
    completion_skus: SkuCompletionQty[];
  }): Promise<boolean> => {
    const assemblingTicket = statusTickets.find(
      (t) => t.project_id === selectedCompletionTicketId,
    );

    if (assemblingTicket?.ticket_type === "Assembling") {
      return saveBundleReceivedQty({
        is_final: Boolean(payload.is_final),
        tally_voucher_no: payload.tally_voucher_no,
        completion_skus: payload.completion_skus.map((s) => ({
          sku_id: s.sku_id,
          qty: s.qty,
          received_qty: s.received_qty ?? 0,
          product_tally_voucher_no: s.product_tally_voucher_no ?? null,
        })),
      });
    }

    if (!selectedCompletionTicketId) return false;

    try {
      const { is_final, completion_skus } = payload;
      const selectedTicket = statusTickets.find(
        (t) => t.project_id === selectedCompletionTicketId,
      );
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
            ? `🎉 Ticket #${selectedCompletionTicketId} unlocked & marked Completed!`
            : `🔓 Ticket #${selectedCompletionTicketId} unlocked & vouchers saved! Ready for next round.`,
        );
        setCompletionDialogOpen(false);
      } catch (error: any) {
        const backendData = error?.response?.data || error?.body || null;
        const inner = backendData?.data || backendData;
        toast.error(inner?.message || "Failed to unlock ticket");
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

  const saveStartDate = async (ticketId: number, date: string) => {
    if (!date) {
      toast.error("Please select a valid date.");
      return;
    }

    try {
      const res = await TicketServices.updateTicketStartDate(ticketId, {
        start_date: date,
      });

      // response must have updated start_date return from backend
      const updatedStartDate = res.data?.data?.start_date || date;

      setStatusTickets((prev) =>
        prev.map((t) =>
          t.project_id === ticketId ? { ...t, start_date: updatedStartDate } : t,
        ),
      );

      toast.success(`✅ Start date updated successfully for Ticket #${ticketId}`);
      setEditingStartId(null); // only here on success
    } catch (err: any) {
      console.error("Failed to update start date", err);

      const msg =
        err?.response?.data?.message ||
        err?.message ||
        "Failed to update start date. Try again.";

      toast.error(msg);

      // DO NOT reset editingStartId
      // stay in edit mode so user can fix
    }
  };

  const saveProjectName = async (ticketId: number) => {
    const trimmed = editingProjectNameValue.trim();
    if (!trimmed) {
      toast.error("Project name cannot be empty.");
      return;
    }

    setSavingProjectNameId(ticketId);
    try {
      const res = await TicketServices.updateTicketDetails(ticketId, {
        project_name: trimmed,
      });
      const updatedName = res.data?.data?.project_name ?? trimmed;
      setStatusTickets((prev) =>
        prev.map((t) =>
          t.project_id === ticketId ? { ...t, project_name: updatedName } : t,
        ),
      );
      toast.success(`Project name updated for Ticket #${ticketId}`);
      setEditingProjectNameId(null);
    } catch (err: any) {
      toast.error(
        err?.response?.data?.message ||
          err?.message ||
          "Failed to update project name.",
      );
    } finally {
      setSavingProjectNameId(null);
    }
  };

  const saveRemarks = async (ticketId: number) => {
    const trimmed = editingRemarksValue.trim();
    setSavingRemarksId(ticketId);
    try {
      const res = await TicketServices.updateTicketDetails(ticketId, {
        remarks: trimmed,
      });
      const updatedRemarks = res.data?.data?.remarks ?? trimmed;
      setStatusTickets((prev) =>
        prev.map((t) =>
          t.project_id === ticketId ? { ...t, remarks: updatedRemarks } : t,
        ),
      );
      toast.success(`Remarks updated for Ticket #${ticketId}`);
      setEditingRemarksId(null);
    } catch (err: any) {
      toast.error(
        err?.response?.data?.message ||
          err?.message ||
          "Failed to update remarks.",
      );
    } finally {
      setSavingRemarksId(null);
    }
  };

  const searchTerm = useSearchStore((state) => state.searchTerm);

  const filteredTickets = React.useMemo(() => {
    const normalizedSearch = searchTerm.toLowerCase();

    let workingTickets = statusTickets.filter((ticket) => {
      // If we are on the closed tab, the backend already applied the search filter.
      // So we bypass local search.
      if (!normalizedSearch || isClosedTab) return true;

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
            (ticket.ticket_type === "Bulk" ||
              ticket.ticket_type === "Bulk-packing"),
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
            (ticket.ticket_type === "Packaging" ||
              ticket.ticket_type === "Assembling"),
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
        const marketingTypes = [
          "NPD",
          "PMN",
          "Gate-Pass(GP Returnable)",
          "Customization",
          "Order",
        ];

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

    // ✅ LOCATION FILTER
    if (selectedLocation && selectedLocation !== "All") {
      workingTickets = workingTickets.filter((ticket) => {
        const loc = ticket.location || "Ahmedabad";
        return loc === selectedLocation;
      });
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
  }, [statusTickets, allUsers, allSkus, searchTerm, activeFilter, sortConfig, selectedLocation, isClosedTab]);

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

  useEffect(() => {
    const loadData = async () => {
      try {
        const [skus, assemblingEligibleSkus, categories] = await Promise.all([
          ProductsService.getAllProducts(),
          ProductsService.getAllProducts(true),
          ProductCategoriesService.getProductCategories(),
        ]);
        setAllSkus(skus);
        setAssemblingSkus(assemblingEligibleSkus);
        setAllCategories(categories || []);
      } catch (error) {
        console.error("Error loading SKUs", error);
      }
    };
    loadData();
  }, []);

  const handleEditSkus = async (ticket: TicketBifurcation) => {
    try {
      // 1. Fetch the LATEST detailed data for the ticket
      // This mirrors the logic in handleEditCompletionSkus
      const response = await TicketServices.getTicketById(ticket.project_id);
      const detailedTicket = response;

      console.log("✅ Fetched detailed ticket for requested SKUs:", detailedTicket);

      // 2. Safely extract the SKUs list
      // Use the comprehensive 'skus' array from the detailed response.
      const skusArray = Array.isArray(detailedTicket.skus)
        ? detailedTicket.skus
        : // Fallback for tickets that may have only a single SKU field (older data structure)
          detailedTicket.sku_id
          ? [{ sku_id: detailedTicket.sku_id, qty: detailedTicket.qty || 0 }]
          : [];

      // 3. Set the state and open the dialog
      setSelectedTicketId(ticket.project_id);

      // Ensure the data structure matches SkuQty[]
      const initialSkuData: SkuQty[] = skusArray.map((s) => ({
        sku_id: s.sku_id,
        qty: s.qty || 0,
      }));

      // ✅ If this is an Export-orders ticket, open price dialog directly
      if (
        ["Export-orders", "Amazon-Exports", "Exports-Exclusive"].includes(
          ticket.channel || "",
        )
      ) {
        setExportPriceSkus(initialSkuData);
        setExportPriceTicketId(ticket.project_id);
        setExportPriceCurrency(ticket.currency || "$");
        setExportPriceLoading(true);
        setExportPriceDialogOpen(true);

        try {
          const res = await ExportOrderServices.getExportOrderItems(
            ticket.project_id,
          );
          const data = res?.data || res;
          setExistingExportItems(data?.items || []);
          setExistingCourierCharges(data?.courier_charges || 0);
          if (data?.currency) {
            setExportPriceCurrency(data.currency);
          }
        } catch (e) {
          console.error("Failed to fetch existing export items", e);
          setExistingExportItems([]);
          setExistingCourierCharges(0);
        } finally {
          setExportPriceLoading(false);
        }
      } else {
        setSkuDialogSkus(
          ticket.ticket_type === "Assembling" ? assemblingSkus : allSkus,
        );
        setEditingSkus(initialSkuData);
        setSkuDialogOpen(true);
      }
    } catch (error) {
      console.error("❌ Error fetching ticket details for SKUs:", error);
      alert(
        `Failed to load requested SKUs: ${
          error instanceof Error ? error.message : "Unknown error"
        }`,
      );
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

  // ✅ Handler for saving export item prices + courier charges
  const handleSaveExportPrices = async (
    items: { sku_id: number; qty: number; price: number }[],
    courierCharges: number,
  ) => {
    if (!exportPriceTicketId) return false;
    try {
      // 1. Update the base SKUs for the ticket
      const baseSkus = items.map((i) => ({ sku_id: i.sku_id, qty: i.qty }));
      const skuRes = await TicketServices.updateTicketSkus(
        exportPriceTicketId,
        baseSkus,
      );
      const updatedSkus = skuRes.data?.data?.skus ?? baseSkus;

      // 2. Update the export order file items
      await ExportOrderServices.updateExportOrderItems(
        exportPriceTicketId,
        items,
        courierCharges,
      );

      // 3. Update UI
      setStatusTickets((prev) =>
        prev.map((t) =>
          t.project_id === exportPriceTicketId ? { ...t, skus: updatedSkus } : t,
        ),
      );

      toast.success("Export order items and prices saved!");
      return true;
    } catch (error: any) {
      console.error("Failed to save export prices:", error);
      toast.error(error?.message || "Failed to save export prices");
      return false;
    }
  };

  const currentUserId = 1; // 👈 REPLACE THIS with the actual current user ID

  const isOwner = tickets.owner_id === currentUserId;
  const isSaving = statusUpdating === tickets.project_id;

  // ✅ Complete: openSkuModal to show SKUs in dialog
  // ✅ This replaces openSkuModal — it opens the existing SkuQtyEditor modal

  const handleExportExcel = async () => {
    try {
      const token = localStorage.getItem("token"); // ⬅ your JWT

      const response = await fetch(
        `${OpenAPI.BASE}/project/ticket/generate-sku-excel?project_id=${viewTicketId}`,
        {
          method: "GET",
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
      );

      if (!response.ok) {
        throw new Error("Failed to download Excel");
      }

      // Convert to file blob
      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);

      // Trigger download
      // const a = document.createElement("a");
      // a.href = url;
      // a.download = `ticket_${viewTicketId}_skus.xlsx`;
      // a.click();

      // // Cleanup
      // window.URL.revokeObjectURL(url);
      window.open(url, "_blank");
    } catch (error) {
      console.error("Excel download failed:", error);
    }
  };
  const handleSaveSentSkus = async (payload: {
    is_final: boolean | null;
    sent_skus: { sku_id: number; sent_qty: number }[];
  }) => {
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

  const handlePrintSkus = () => {
    if (!printTicket) return;
    const token = localStorage.getItem("token");

    const url = `${OpenAPI.BASE}/project/ticket/print-skus?project_id=${viewTicketId}`;

    window.open(url, "_blank");
  };

  const handlePrintLabels = async (type: "ean_code_label" | "general" | "sample_barcode") => {
    const itemsToPrint = viewSkus.filter((item) =>
      selectedSkuIds.includes(item.sku_id),
    );

    if (itemsToPrint.length === 0) {
      toast.error("Please select at least one SKU to print.");
      return;
    }

    const labelName =
      type === "ean_code_label"
        ? "EAN"
        : type === "sample_barcode"
          ? "Sample"
          : "General";
    setIsPrintingLabels(
      type === "ean_code_label"
        ? "ean"
        : type === "sample_barcode"
          ? "sample"
          : "general",
    );
    toast.info(`Generating ${labelName} labels...`);

    try {
      const payload = {
        sku: itemsToPrint.map((item) => {
          const product = allSkus.find((p) => p.id === item.sku_id);
          return (product?.sku || `SKU-${item.sku_id}`) as string;
        }),

        price: itemsToPrint.map((item) => {
          const product = allSkus.find((p) => p.id === item.sku_id);
          return product?.mrp !== undefined && product?.mrp !== null
            ? Number(product.mrp)
            : 0;
        }),

        productName: itemsToPrint.map((item) => {
          const product = allSkus.find((p) => p.id === item.sku_id);
          if (type === "sample_barcode") {
            return product?.name || product?.sku || `SKU-${item.sku_id}`;
          }
          let name = product?.name || product?.sku || `SKU-${item.sku_id}`;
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
          return (product?.barcode || product?.sku || `SKU-${item.sku_id}`) as string;
        }),

        category: itemsToPrint.map((item) => {
          const product = allSkus.find((p) => p.id === item.sku_id);
          const cat = allCategories?.find((c) => c.id === product?.category);
          return cat?.description || cat?.code || "General";
        }),

        make: itemsToPrint.map(() => "HandCrafted"),
        barcodetype: itemsToPrint.map(() => type as string),
        quantity: itemsToPrint.map((item) => (item.qty && item.qty > 0 ? item.qty : 1)),
      };

      const response = await PrintLabelService.generateLabel(payload);
      PrintLabelService.openPdf(response);
    } catch (err: any) {
      toast.error(err.message || "Failed to generate labels.");
    } finally {
      setIsPrintingLabels(null);
    }
  };

  const handlePrintEanLabels = () => handlePrintLabels("ean_code_label");
  const handlePrintSampleLabels = () => handlePrintLabels("sample_barcode");
  const handlePrintGeneralLabels = () => handlePrintLabels("general");

  const canPrint = Boolean(
    printTicket &&
      printableTypes.includes(printTicket.ticket_type) &&
      printTicket.assigned_department === "Production" &&
      printTicket.skus.some((s) => (s.sent_qty || 0) > 0),
  );

  const openFollowOnDialog = (ticket: any) => {
    setSelectedTicket(ticket.project_id); // Store the specific ticket object
    setNewRemark(""); // Clear any previous text in the textarea
    setFollowOnOpen(true); // Open the Dialog
  };

  // Change 1: Don't pass selectedTicket as a parameter here if it's already in state
  const submitFollowOn = async () => {
    // Change 2: Ensure we have the ID.
    // If your state stores the whole object, use selectedTicket.project_id
    const ticketId =
      typeof selectedTicket === "object"
        ? selectedTicket?.project_id
        : selectedTicket;

    if (!newRemark.trim() || !ticketId) {
      toast.error("Invalid Ticket ID");
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await TicketServices.addFollowOn(
        ticketId, // Pass the NUMBER, not the OBJECT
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
      setIsSubmitting(false);
    }
  };

  return (
    <div className="w-full max-w-[1550px] mx-auto px-4 sm:px-6 py-8 bg-white dark:bg-gray-900 text-gray-900 dark:text-white rounded-2xl shadow-2xl border border-gray-200 dark:border-gray-800">
      {/* Header Section */}
      <div className="flex flex-col sm:flex-row justify-between items-center mb-8 gap-4">
        <h2 className="text-3xl font-bold tracking-tight text-center sm:text-left">
          Ticket Preview
        </h2>

        <div className="flex gap-3">
          <button
            onClick={() => setBulkHamleysDialogOpen(true)}
            className="flex items-center gap-2 bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold px-4 py-2.5 rounded-lg shadow-md transition-all duration-200 transform hover:scale-[1.02]"
            title="Bulk upload Hamleys PO files to create tickets"
          >
            <Building2 className="h-5 w-5" />
            <span>Bulk Hamleys POs</span>
          </button>

          <Link href="/project-house/transfer">
            <button className="flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold px-5 py-2.5 rounded-lg shadow-md transition-all duration-200 transform hover:scale-[1.02]">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                className="h-5 w-5"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <rect x="2" y="3" width="20" height="14" rx="2" ry="2"></rect>
                <line x1="8" y1="21" x2="16" y2="21"></line>
                <line x1="12" y1="17" x2="12" y2="21"></line>
              </svg>
              <span>Transfer Plan</span>
            </button>
          </Link>

          <Link href="/project-house/add-ticket">
            <button className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold px-5 py-2.5 rounded-lg shadow-md transition-all duration-200 transform hover:scale-[1.02]">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                className="h-5 w-5"
                viewBox="0 0 20 20"
                fill="currentColor"
              >
                <path
                  fillRule="evenodd"
                  d="M10 5a1 1 0 011 1v3h3a1 1 0 110 2h-3v3a1 1 0 11-2 0v-3H6a1 1 0 110-2h3V6a1 1 0 011-1z"
                  clipRule="evenodd"
                />
              </svg>
              <span>Add New Ticket</span>
            </button>
          </Link>
        </div>
      </div>
      <div className="mb-6 flex items-center justify-between border-b border-gray-200 dark:border-gray-700 min-w-0">
        {!isClosedTab && (
          <div className="flex items-center space-x-1 sm:space-x-1.5 overflow-x-auto scrollbar-none min-w-0">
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
              <React.Fragment key={filter}>
                <button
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
              py-2 px-3 sm:px-3.5 text-xs sm:text-sm font-medium transition-colors duration-200 whitespace-nowrap
              ${
                activeFilter === filter.toLowerCase()
                  ? "border-b-2 border-blue-600 text-blue-600 dark:text-blue-400 font-semibold"
                  : "text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200"
              }
            `}
                >
                  {filter === "Packaging"
                    ? "Packaging/Assembling"
                    : filter === "WareHouse"
                    ? "WareHouse"
                    : filter}{" "}
                  Tickets
                </button>
                {/* ✅ Planning Dashboard button — only when WareHouse tab is active */}
                {filter === "WareHouse" && activeFilter === "warehouse" && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setWhDashOpen(true);
                    }}
                    title="Open Executive Warehouse SKU & Deadline Planning Matrix"
                    className="self-center ml-1 my-1 inline-flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded-lg bg-gradient-to-r from-indigo-600 via-indigo-700 to-purple-700 hover:from-indigo-500 hover:to-purple-600 text-white shadow-sm hover:shadow transition-all cursor-pointer border border-indigo-400/30 whitespace-nowrap"
                  >
                    <BarChart3 className="w-3.5 h-3.5" />
                    <span>Planning Matrix</span>
                  </button>
                )}
                {/* ✅ Bulk Channel Planning Matrix button — only when Bulk tab is active */}
                {filter === "Bulk" && activeFilter === "bulk" && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setBulkMatrixOpen(true);
                    }}
                    title="Open Bulk Channel SKU Planning Matrix (Blinkit, Amazon, Swiggy etc.)"
                    className="self-center ml-1 my-1 inline-flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded-lg bg-gradient-to-r from-orange-500 via-orange-600 to-red-600 hover:from-orange-400 hover:to-red-500 text-white shadow-sm hover:shadow transition-all cursor-pointer border border-orange-400/30 whitespace-nowrap"
                  >
                    <BarChart3 className="w-3.5 h-3.5" />
                    <span>Planning Matrix</span>
                  </button>
                )}
              </React.Fragment>
            ))}
          </div>
        )}
        <div className="flex items-center space-x-3 flex-shrink-0 pl-3 ml-auto">
          {/* ✅ Location Filter with Clear Option */}
          <div className="flex items-center bg-gray-50 dark:bg-gray-800 rounded-md border border-gray-200 dark:border-gray-700 px-3 py-0.5 shadow-sm">
            <label className="text-xs font-semibold text-gray-500 dark:text-gray-400 mr-2 uppercase tracking-wider whitespace-nowrap">
              Location:
            </label>
            <select
              value={selectedLocation}
              onChange={(e) => onLocationChange(e.target.value)}
              className="bg-transparent text-sm py-1 focus:outline-none text-gray-700 dark:text-gray-200 cursor-pointer font-medium appearance-none"
            >
              <option value="All">All Locations</option>
              <option value="Ahmedabad">Ahmedabad</option>
              <option value="Delhi">Delhi</option>
            </select>
            {selectedLocation !== "All" && (
              <button
                onClick={() => onLocationChange("All")}
                className="ml-2 text-gray-400 hover:text-red-500 transition-colors flex items-center justify-center bg-gray-200 dark:bg-gray-700 rounded-full p-0.5"
                title="Clear Location Filter"
              >
                <X size={12} strokeWidth={3} />
              </button>
            )}
          </div>

          {/* ✅ Per-page selector (closed tab only) */}
          {isClosedTab && onPerPageChange && (
            <div className="flex items-center bg-gray-50 dark:bg-gray-800 rounded-md border border-gray-200 dark:border-gray-700 px-3 py-0.5 shadow-sm gap-2">
              <label className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider whitespace-nowrap">
                Per page:
              </label>
              <select
                value={perPage}
                onChange={(e) => onPerPageChange(Number(e.target.value))}
                className="bg-transparent text-sm py-1 focus:outline-none text-gray-700 dark:text-gray-200 cursor-pointer font-medium appearance-none"
              >
                <option value={25}>25</option>
                <option value={50}>50</option>
                <option value={100}>100</option>
                <option value={0}>All</option>
              </select>
            </div>
          )}

          <div className="text-sm font-medium text-gray-500 dark:text-gray-400 whitespace-nowrap">
            Total Tickets: {isClosedTab && pagination ? pagination.total_items : filteredTickets.length}
          </div>
        </div>
      </div>

      {/* Table Section */}
      <div className="border-t border-gray-300 dark:border-gray-700 pt-6">
        <div className="relative max-w-full overflow-x-auto overflow-y-auto h-[80vh] scrollbar-thin dark:scrollbar-thumb-gray-700 scrollbar-thumb-gray-300 ">
          <table className="min-w-max border-collapse text-sm">
            <thead className="sticky top-0 bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 uppercase text-xs font-semibold tracking-wide z-30">
              <tr>
                <th className="sticky left-0 bg-gray-100 dark:bg-gray-800 z-40 px-6 py-3 text-left border-r border-gray-200 dark:border-gray-700 shadow-[6px_0_10px_-4px_rgba(0,0,0,0.25)]">
                  Actions
                </th>
                <th
                  className="sticky left-[80px] bg-gray-100 dark:bg-gray-800 z-40 px-6 py-3 text-left cursor-pointer hover:text-blue-500 transition-colors border-r border-gray-200 dark:border-gray-700 shadow-[4px_0_6px_-2px_rgba(0,0,0,0.20)]"
                  onClick={() => handleSort("project_id")}
                >
                  ID {getSortIcon("project_id")}
                </th>
                <th className="px-6 py-3 text-left">sub_ticket_count</th>
                <th className="px-6 py-3 text-left">Project Name</th>
                <th
                  className="px-6 py-3 text-left cursor-pointer hover:text-blue-500 transition-colors"
                  onClick={() => handleSort("deadline_date")}
                >
                  deadline {getSortIcon("deadline_date")}
                </th>
                <th className="px-6 py-3 text-left">Requester</th>
                <th className="px-6 py-3 text-left">Owner</th>
                <th className="px-6 py-3 text-left">SKU Metrics</th>
                <th className="px-6 py-3 text-left">SKU / Qty</th>
                <th className="px-6 py-3 text-left min-w-[200px] text-purple-600">
                  Completion Qty
                </th>
                <th className="px-6 py-3 text-left">Ticket Type</th>
                <th className="px-6 py-3 text-left">Department</th>
                <th className="px-6 py-3 text-left">Location</th>
                <th className="px-6 py-3 text-left">Status</th>
                <th className="px-6 py-3 text-left">Raised On</th>
                {showPackagingVoucherColumn && (
                  <th className="px-6 py-3 text-left min-w-[160px]">
                    Tally Voucher
                  </th>
                )}

                <th className="px-6 py-3 text-left">Remarks</th>
                <th className="px-6 py-3 text-left">Start_date</th>
                <th className="px-6 py-3 text-left">Completion_date</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-gray-300 dark:divide-gray-700">
              {filteredTickets.length > 0 ? (
                filteredTickets.map((ticket) => (
                  <tr
                    key={ticket.project_id}
                    className="hover:bg-blue-50 dark:hover:bg-gray-800 transition-all duration-200"
                  >
                    <td
                      className="sticky left-0
    bg-white dark:bg-gray-800
    border-r border-gray-200 dark:border-gray-700
    z-10
    backdrop-blur-md
    shadow-[6px_0_10px_-4px_rgba(0,0,0,0.25)]
    dark:shadow-[6px_0_10px_-4px_rgba(0,0,0,0.55)]
    px-4 py-4"
                    >
                      <Link
                        href={`/project-house/sub_project/${ticket.project_id}`}
                        className=" dark:text-black-400 hover:text-blue-400  dark:hover:text-blue-400"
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
                        title="View Activity History"
                      >
                        <History
                          size={18}
                          className={cn(
                            "transition-colors",
                            ticket.activity_log
                              ? "text-blue-500 hover:text-blue-600 font-bold"
                              : "text-gray-400 hover:text-blue-400",
                          )}
                        />
                      </button>
                    </td>
                    <td
                      className="sticky left-[80px]
    bg-white dark:bg-gray-800
    border-r border-gray-200 dark:border-gray-700
    z-10
    shadow-[4px_0_6px_-2px_rgba(0,0,0,0.20)]
    dark:shadow-[4px_0_6px_-2px_rgba(0,0,0,0.55)]
    px-4 py-4"
                    >
                      #{ticket.project_id}
                    </td>

                    <td className="px-4 py-4 dark:text-blue-400">
                      {ticket.sub_ticket_count || "0"}
                    </td>

                    <td className="px-4 py-4 text-gray-800 dark:text-gray-400">
                      <div className="flex items-center gap-2 group">
                        {editingProjectNameId === ticket.project_id ? (
                          <div className="flex items-center gap-1.5 w-full min-w-[200px]">
                            <input
                              type="text"
                              value={editingProjectNameValue}
                              onChange={(e) =>
                                setEditingProjectNameValue(e.target.value)
                              }
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  saveProjectName(ticket.project_id);
                                } else if (e.key === "Escape") {
                                  setEditingProjectNameId(null);
                                }
                              }}
                              disabled={savingProjectNameId === ticket.project_id}
                              className="flex-1 px-2 py-1 text-sm rounded border border-blue-400 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                              autoFocus
                            />
                            <button
                              type="button"
                              onClick={() => saveProjectName(ticket.project_id)}
                              disabled={savingProjectNameId === ticket.project_id}
                              className="text-xs font-semibold px-2 py-1 rounded bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
                              title="Save project name"
                            >
                              {savingProjectNameId === ticket.project_id ? "..." : "Save"}
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingProjectNameId(null)}
                              disabled={savingProjectNameId === ticket.project_id}
                              className="text-xs px-1.5 py-1 rounded text-gray-500 hover:text-gray-700 dark:hover:text-gray-300"
                              title="Cancel"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <>
                            <span>{ticket.project_name || "N/A"}</span>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingProjectNameId(ticket.project_id);
                                setEditingProjectNameValue(ticket.project_name || "");
                              }}
                              className="p-1 rounded text-gray-400 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-900/30 transition-colors flex-shrink-0"
                              title="Edit project name"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                        {ticket.channel === "Myntra-Sjit" &&
                          ticket.myntra_status && (
                            <TooltipProvider>
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <div
                                    className={cn(
                                      "w-3 h-3 rounded-full shadow-sm cursor-help flex-shrink-0",
                                      ticket.myntra_status === "carton_uploaded"
                                        ? "bg-green-500"
                                        : ticket.myntra_status ===
                                            "packing_uploaded"
                                          ? "bg-blue-500"
                                          : ticket.myntra_status === "po_uploaded"
                                            ? "bg-yellow-400"
                                            : "bg-gray-300",
                                    )}
                                  />
                                </TooltipTrigger>
                                <TooltipContent>
                                  {ticket.myntra_status === "carton_uploaded"
                                    ? "Carton Label Uploaded"
                                    : ticket.myntra_status === "packing_uploaded"
                                      ? "Packing List Uploaded"
                                      : "PO Uploaded"}
                                </TooltipContent>
                              </Tooltip>
                            </TooltipProvider>
                          )}
                      </div>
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
                            {formatDateGlobal(ticket.deadline_date)}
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
                                    className="w-full bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded px-2 py-1 text-sm outline-none focus:ring-1 focus:ring-blue-500"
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
                                  <span>
                                    {formatDateGlobal(ticket.revised_deadline)}
                                  </span>
                                  <Pencil
                                    size={12}
                                    className="opacity-0 group-hover:opacity-100 transition-opacity ml-auto"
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

                    <td className="px-4 py-4  dark:text-gray-400">
                      {ownerLookup(ticket.requester_id, allUsers)}
                    </td>

                    <td className="px-4 py-4">
                      {ownerLookup(ticket.owner_id, allUsers)}
                    </td>

                    <td className="px-6 py-4 text-sm font-semibold min-w-[160px] align-top">
                      {/* Calculate metrics and display */}
                      {(() => {
                        const metrics = calculateSkuMetrics(ticket.skus);
                        return (
                          <div className="flex flex-col space-y-2">
                            {/* SKU Count */}
                            <div className="flex justify-between items-center text-xs font-medium bg-gray-50 dark:bg-gray-900 rounded-md px-2 py-1">
                              <span className="text-gray-600 dark:text-gray-400">
                                SKU Count:
                              </span>
                              <span className="text-gray-900 dark:text-gray-100 font-semibold">
                                {metrics.skuCount}
                              </span>
                            </div>

                            {/* Total Qty */}
                            <div className="flex justify-between items-center text-xs font-medium bg-gray-50 dark:bg-gray-900 rounded-md px-2 py-1">
                              <span className="text-gray-600 dark:text-gray-400">
                                Total Qty:
                              </span>
                              <span className="text-gray-900 dark:text-gray-100 font-semibold">
                                {metrics.totalQty}
                              </span>
                            </div>
                          </div>
                        );
                      })()}
                    </td>

                    {/* ✅ SKU/Qty column */}
                    <td className="px-4 py-4 text-sm align-top min-w-[180px]">
                      <div className="flex flex-col space-y-2">
                        {/* Show the first SKU */}
                        {ticket.skus.slice(0, 1).map((s, i) => (
                          <div
                            key={i}
                            className="flex justify-between items-center rounded-md bg-gray-50 dark:bg-gray-800 px-2 py-1 text-xs font-medium border border-gray-200 dark:border-gray-700"
                          >
                            <span className="text-gray-700 dark:text-gray-200 truncate">
                              {skuLookup(s.sku_id)}
                            </span>
                            <span className="text-gray-900 dark:text-white font-semibold">
                              {s.qty}
                            </span>
                          </div>
                        ))}

                        {/* 👁 View more SKUs */}
                        {ticket.skus.length > 0 && (
                          <Button
                            size="sm"
                            variant="ghost"
                            className="text-blue-500 hover:text-blue-400 transition-all duration-150 text-xs h-7 px-2 self-start"
                            onClick={() => {
                              setViewSkus(ticket.skus);
                              setPrintTicket(ticket);
                              setViewTicketId(ticket.project_id);
                              setSkuViewDialogOpen(true);
                            }}
                          >
                            {ticket.skus.length > 1
                              ? `+${ticket.skus.length - 1} more`
                              : "View SKU"}
                          </Button>
                        )}

                        {/* ✏️ Edit SKUs — locked once the Assembling component
                            deduction sheet has been downloaded */}
                        {!ticket.is_component_sheet_downloaded && (
                          <button
                            onClick={() => handleEditSkus(ticket)}
                            className="flex items-center gap-1 text-yellow-500 hover:text-yellow-400 transition-all duration-150 text-xs font-medium self-start"
                          >
                            <Pencil size={14} /> Add SKUs
                          </button>
                        )}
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
                              <div className="flex items-center gap-1.5 flex-shrink-0">
                                <span className="text-purple-700 dark:text-purple-300 font-bold">
                                  {s.completion_qty}
                                </span>
                                {s.product_tally_voucher_no && (
                                  <span
                                    className="text-[10px] font-mono px-1 py-0.5 rounded bg-purple-100 text-purple-800 dark:bg-purple-900/50 dark:text-purple-200 border border-purple-200 dark:border-purple-800 font-semibold"
                                    title={`Product Voucher: ${s.product_tally_voucher_no}`}
                                  >
                                    {s.product_tally_voucher_no}
                                  </span>
                                )}
                              </div>
                            </div>
                          ))}

                        {/* 👁 View more Completion SKUs button */}
                        {ticket.skus.filter(
                          (s) => s.completion_qty && s.completion_qty > 0,
                        ).length > 0 && (
                          <Button
                            size="sm"
                            variant="ghost"
                            className="text-purple-500 hover:text-purple-400 transition-all duration-150 text-xs h-7 px-2 self-start"
                            onClick={() => {
                              // Filter and map the completion data for the view modal
                              const completed = ticket.skus
                                .filter(
                                  (s) => s.completion_qty && s.completion_qty > 0,
                                )
                                .map((s) => ({
                                  sku_id: s.sku_id,
                                  qty: s.completion_qty || 0,
                                  assigned_qty: s.assigned_qty || 0,
                                  product_tally_voucher_no: s.product_tally_voucher_no,
                                }));

                              setViewCompletionSkus(completed);
                              setViewCompletionTicketId(ticket.project_id);
                              setCompletionViewDialogOpen(true);
                            }}
                          >
                            {ticket.skus.filter(
                              (s) => s.completion_qty && s.completion_qty > 0,
                            ).length > 1
                              ? `+${
                                  ticket.skus.filter(
                                    (s) => s.completion_qty && s.completion_qty > 0,
                                  ).length - 1
                                } more`
                              : "View SKU"}
                          </Button>
                        )}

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

                    <td className="px-4 py-4 dark:text-purple-500">
                      {ticket.ticket_type || "General"}{" "}
                    </td>
                    <td className="px-4 py-4 dark:text-purple-500">
                      {ticket.assigned_department || "N/A"}{" "}
                    </td>
                    <td className="px-4 py-4">
                      {ticket.location ? (
                        <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200 shadow-sm border border-blue-200 dark:border-blue-700">
                          {ticket.location}
                        </span>
                      ) : (
                        <span className="text-gray-400 text-xs italic">
                          Ahmedabad
                        </span>
                      )}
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

                    <td className="px-4 py-4 ">
                      {formatDateGlobal(ticket.created_at)}
                    </td>

                    {showPackagingVoucherColumn && (
                      <td className="px-4 py-4 min-w-[160px]">
                        {ticket.tally_voucher_no ? (
                          // ✅ READ ONLY VIEW
                          <span className="text-sm font-semibold text-gray-800 dark:text-gray-200">
                            {ticket.tally_voucher_no}
                          </span>
                        ) : (
                          // ✏️ EDITABLE INPUT (only when empty)
                          <input
                            type="text"
                            placeholder="Enter voucher"
                            className="w-full border px-2 py-1 rounded text-sm
                   bg-white dark:bg-gray-800
                   border-gray-300 dark:border-gray-600
                   focus:ring-2 focus:ring-blue-500 outline-none"
                            onKeyDown={async (e) => {
                              if (e.key !== "Enter") return;

                              const value = e.currentTarget.value.trim();
                              if (!value) {
                                toast.error("Voucher number cannot be empty");
                                return;
                              }

                              try {
                                if (ticket.ticket_type === "Assembling") {
                                  await TicketServices.setAssemblingTallyVoucher(
                                    ticket.project_id,
                                    { tally_voucher_no: value },
                                  );
                                } else {
                                  await TicketServices.updateTallyVoucher(
                                    ticket.project_id,
                                    { tally_voucher_no: value },
                                  );
                                }

                                // 🔒 Lock it in UI
                                setStatusTickets((prev) =>
                                  prev.map((t) =>
                                    t.project_id === ticket.project_id
                                      ? { ...t, tally_voucher_no: value }
                                      : t,
                                  ),
                                );

                                toast.success("Voucher saved");
                              } catch (error: any) {
                                const backendData =
                                  error?.response?.data || error?.body || null;
                                const inner = backendData?.data || backendData;
                                toast.error(
                                  inner?.message || "Failed to save voucher",
                                );
                              }
                            }}
                          />
                        )}
                      </td>
                    )}

                    {/* REMARKS COLUMN: Interactive and readable */}
                    <td className="px-4 py-4 text-gray-800 dark:text-gray-400 max-w-[240px] align-top">
                      <div className="flex flex-col gap-1">
                        {/* Initial Remark Label + Edit Button */}
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-[10px] font-semibold text-gray-500 uppercase tracking-wider">
                            Remarks:
                          </p>
                          {editingRemarksId !== ticket.project_id && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingRemarksId(ticket.project_id);
                                setEditingRemarksValue(ticket.remarks || "");
                              }}
                              className="p-0.5 rounded text-gray-400 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-900/30 transition-colors"
                              title="Edit remarks"
                            >
                              <Pencil className="w-3 h-3" />
                            </button>
                          )}
                        </div>

                        {editingRemarksId === ticket.project_id ? (
                          <div className="flex flex-col gap-1.5 mt-0.5">
                            <textarea
                              rows={3}
                              value={editingRemarksValue}
                              onChange={(e) => setEditingRemarksValue(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === "Escape") {
                                  setEditingRemarksId(null);
                                } else if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
                                  saveRemarks(ticket.project_id);
                                }
                              }}
                              disabled={savingRemarksId === ticket.project_id}
                              placeholder="Enter remarks..."
                              className="w-full px-2 py-1.5 text-xs rounded border border-blue-400 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-500 resize-y"
                              autoFocus
                            />
                            <div className="flex items-center gap-1.5 justify-end">
                              <button
                                type="button"
                                onClick={() => setEditingRemarksId(null)}
                                disabled={savingRemarksId === ticket.project_id}
                                className="text-[11px] px-2 py-0.5 rounded border border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                onClick={() => saveRemarks(ticket.project_id)}
                                disabled={savingRemarksId === ticket.project_id}
                                className="text-[11px] font-semibold px-2.5 py-0.5 rounded bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
                              >
                                {savingRemarksId === ticket.project_id ? "Saving..." : "Save"}
                              </button>
                            </div>
                          </div>
                        ) : ticket.remarks ? (
                          <div
                            className="group cursor-pointer hover:bg-gray-100 dark:hover:bg-gray-800 p-1 rounded transition-colors"
                            onClick={() => {
                              setViewRemarks(ticket.remarks);
                              setRemarksDialogOpen(true);
                            }}
                            title="Click to view full remarks"
                          >
                            <p className="line-clamp-2 text-sm italic leading-snug text-gray-700 dark:text-gray-300">
                              {ticket.remarks}
                            </p>
                            <span className="text-[10px] text-blue-500 opacity-0 group-hover:opacity-100 transition-opacity">
                              Click to expand
                            </span>
                          </div>
                        ) : (
                          <span className="text-sm text-gray-400 italic">
                            No remarks provided
                          </span>
                        )}

                        {/* Follow-on Remarks Preview (Only showing if they exist, no "Add" button here) */}
                        {ticket.follow_on_remarks && (
                          <div
                            className="mt-2 bg-blue-50/50 dark:bg-blue-900/10 p-2 rounded border border-blue-100 dark:border-blue-900 cursor-pointer hover:bg-blue-100 dark:hover:bg-blue-900/20"
                            onClick={() => {
                              // If you want a separate view for follow-on history,
                              // you can use setViewRemarks(ticket.follow_on_remarks)
                              // or a new state/dialog.
                              setViewRemarks(ticket.follow_on_remarks);
                              setRemarksDialogOpen(true);
                            }}
                          >
                            <p className="text-[10px] font-bold text-blue-600 dark:text-blue-400 uppercase">
                              Latest Update:
                            </p>
                            <p className="line-clamp-1 text-xs text-gray-600 dark:text-gray-400">
                              {ticket.follow_on_remarks}
                            </p>
                          </div>
                        )}
                      </div>
                    </td>
                    <td
                      className="px-4 py-4 cursor-pointer group"
                      onClick={() => setEditingStartId(ticket.project_id)}
                    >
                      {editingStartId === ticket.project_id ? (
                        <input
                          type="date"
                          value={manualDate}
                          onChange={(e) => setManualDate(e.target.value)}
                          onBlur={() =>
                            saveStartDate(ticket.project_id, manualDate)
                          }
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              saveStartDate(ticket.project_id, manualDate);
                            }
                            if (e.key === "Escape") {
                              setEditingStartId(null);
                            }
                          }}
                          className="border px-2 py-1 rounded text-sm bg-white dark:bg-gray-800 border-gray-300 dark:border-gray-600 focus:ring-2 focus:ring-blue-500 outline-none"
                          autoFocus
                        />
                      ) : (
                        <div className="flex items-center gap-1 text-sm text-gray-800 dark:text-gray-200">
                          <span>
                            {ticket.start_date
                              ? formatDate(ticket.start_date)
                              : "—"}
                          </span>
                          <span className="opacity-0 group-hover:opacity-100 transition-opacity text-gray-400 hover:text-blue-500">
                            ✏️
                          </span>
                        </div>
                      )}
                    </td>

                    <td className="px-4 py-4">
                      {formatDate(ticket.completion_date)}
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td
                    colSpan={9}
                    className="px-4 py-4 text-center text-gray-400 italic"
                  >
                    No tickets match your search.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* ── Pagination bar (closed tab only) ─────────────────────────── */}
        {isClosedTab && pagination && onPageChange && (
          <div className={`flex items-center justify-between mt-3 px-1 transition-opacity duration-200 ${
            isFetchingPage ? "opacity-60 pointer-events-none" : ""
          }`}>
            <p className="text-sm text-gray-500 dark:text-gray-400">
              Showing{" "}
              {pagination.per_page * (pagination.current_page - 1) + 1}–
              {Math.min(pagination.per_page * pagination.current_page, pagination.total_items)}{" "}
              of {pagination.total_items} tickets
              {isFetchingPage && (
                <span className="ml-2 inline-flex items-center gap-1 text-blue-500">
                  <span className="w-3 h-3 border-2 border-blue-400 border-t-blue-600 rounded-full animate-spin inline-block" />
                  Loading…
                </span>
              )}
            </p>

            <div className="flex items-center gap-1">
              {/* Previous */}
              <button
                onClick={() => onPageChange(currentPage - 1)}
                disabled={!pagination.has_prev}
                className="px-3 py-1.5 text-sm rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 hover:bg-gray-50 dark:hover:bg-gray-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                ← Prev
              </button>

              {/* Page number buttons with ellipsis */}
              {(() => {
                const total = pagination.total_pages;
                const cur = pagination.current_page;
                const pages: (number | "…")[] = [];
                if (total <= 7) {
                  for (let i = 1; i <= total; i++) pages.push(i);
                } else {
                  pages.push(1);
                  if (cur > 4) pages.push("…");
                  for (let i = Math.max(2, cur - 2); i <= Math.min(total - 1, cur + 2); i++) pages.push(i);
                  if (cur < total - 3) pages.push("…");
                  pages.push(total);
                }
                return pages.map((p, i) =>
                  p === "…" ? (
                    <span key={`ellipsis-${i}`} className="px-2 py-1.5 text-sm text-gray-400">…</span>
                  ) : (
                    <button
                      key={p}
                      onClick={() => onPageChange(p as number)}
                      className={`px-3 py-1.5 text-sm rounded-md border transition-colors ${
                        p === cur
                          ? "bg-blue-600 text-white border-blue-600 font-semibold"
                          : "border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 hover:bg-gray-50 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-200"
                      }`}
                    >
                      {p}
                    </button>
                  )
                );
              })()}

              {/* Next */}
              <button
                onClick={() => onPageChange(currentPage + 1)}
                disabled={!pagination.has_next}
                className="px-3 py-1.5 text-sm rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 hover:bg-gray-50 dark:hover:bg-gray-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                Next →
              </button>
            </div>
          </div>
        )}

        {/* ✳️ View All SKUs Modal */}
        <Dialog open={skuViewDialogOpen} onOpenChange={setSkuViewDialogOpen}>
          {skuViewDialogOpen && (
            <DialogContent className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl shadow-2xl sm:max-w-[780px] w-full p-0 overflow-hidden">
            {(() => {
              const activeViewTicket =
                printTicket ||
                statusTickets.find((t) => t.project_id === viewTicketId) ||
                tickets.find((t) => t.project_id === viewTicketId);

              const filteredViewSkus = viewSkus.filter((s) => {
                if (!skuSearchTerm.trim()) return true;
                const term = skuSearchTerm.toLowerCase().trim();
                const product = allSkus.find((sku) => sku.id === s.sku_id);
                const skuCode = (product?.sku || "").toLowerCase();
                const productName = (product?.name || "").toLowerCase();
                return (
                  skuCode.includes(term) ||
                  productName.includes(term) ||
                  String(s.sku_id).includes(term)
                );
              });

              const isAllSelected =
                viewSkus.length > 0 && selectedSkuIds.length === viewSkus.length;

              return (
                <>
                  {/* 🧾 Header */}
                  <div className="p-6 pb-4 border-b border-gray-100 dark:border-gray-800">
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/60 border border-blue-100 dark:border-blue-900 flex items-center justify-center flex-shrink-0">
                          <Package className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                        </div>
                        <div>
                          <DialogTitle className="text-lg font-bold text-gray-900 dark:text-gray-100 flex items-center gap-2 flex-wrap">
                            <span>Ticket #{viewTicketId} SKUs</span>
                            <span className="text-xs px-2.5 py-0.5 rounded-full font-semibold bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300 border border-gray-200 dark:border-gray-700">
                              {viewSkus.length} {viewSkus.length === 1 ? "Item" : "Items"}
                            </span>
                            {activeViewTicket?.ticket_type && (
                              <span className="text-xs px-2.5 py-0.5 rounded-full font-semibold bg-blue-50 text-blue-700 dark:bg-blue-950/80 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                                {activeViewTicket.ticket_type}
                              </span>
                            )}
                            {activeViewTicket?.assigned_department && (
                              <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-purple-50 text-purple-700 dark:bg-purple-950/50 dark:text-purple-300 border border-purple-200 dark:border-purple-800">
                                {activeViewTicket.assigned_department}
                              </span>
                            )}
                          </DialogTitle>
                          <DialogDescription className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                            Select SKUs below to print EAN or General labels, or link to a manufacturing plan.
                          </DialogDescription>
                        </div>
                      </div>

                      {/* Quick Select/Deselect All Toggle */}
                      {viewSkus.length > 0 && !isAssemblingViewTicket && (
                        <div className="flex items-center gap-2 flex-shrink-0 pr-6 sm:pr-0">
                          <span className="text-xs font-medium text-gray-500 dark:text-gray-400 hidden sm:inline">
                            {selectedSkuIds.length} of {viewSkus.length} selected
                          </span>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              setSelectedSkuIds(
                                isAllSelected ? [] : viewSkus.map((s) => s.sku_id),
                              );
                            }}
                            className="h-8 text-xs font-semibold px-2.5 border-gray-300 dark:border-gray-600 hover:bg-gray-100 dark:hover:bg-gray-800"
                          >
                            {isAllSelected ? (
                              <>
                                <CheckSquare className="w-3.5 h-3.5 mr-1 text-blue-600" />
                                Deselect All
                              </>
                            ) : (
                              <>
                                <Square className="w-3.5 h-3.5 mr-1 text-gray-400" />
                                Select All
                              </>
                            )}
                          </Button>
                        </div>
                      )}
                    </div>

                    {/* Search bar inside dialog */}
                    {viewSkus.length > 3 && (
                      <div className="relative mt-3.5">
                        <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          value={skuSearchTerm}
                          onChange={(e) => setSkuSearchTerm(e.target.value)}
                          placeholder="Search by SKU code or product name..."
                          className="w-full pl-9 pr-8 py-2 text-xs rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/60 text-gray-900 dark:text-gray-100 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white dark:focus:bg-gray-900 transition-all"
                        />
                        {skuSearchTerm && (
                          <button
                            onClick={() => setSkuSearchTerm("")}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {/* 📦 SKU LIST */}
                  <div className="p-6 py-3 max-h-[340px] overflow-y-auto space-y-2">
                    {filteredViewSkus.length === 0 ? (
                      <div className="py-10 text-center text-gray-400 dark:text-gray-500">
                        <Package className="w-8 h-8 mx-auto mb-2 opacity-40" />
                        <p className="text-xs font-medium">No matching SKUs found</p>
                      </div>
                    ) : (
                      filteredViewSkus.map((s, i) => {
                        const productDetails = allSkus.find((sku) => sku.id === s.sku_id);
                        const imageUrl = productDetails?.image_url;
                        const isSelected = selectedSkuIds.includes(s.sku_id);

                        return (
                          <div
                            key={i}
                            onClick={() => {
                              if (!isAssemblingViewTicket) {
                                setSelectedSkuIds((prev) =>
                                  prev.includes(s.sku_id)
                                    ? prev.filter((id) => id !== s.sku_id)
                                    : [...prev, s.sku_id],
                                );
                              }
                            }}
                            className={`flex justify-between items-center p-2.5 rounded-xl text-sm border transition-all duration-150 cursor-pointer ${
                              isSelected
                                ? "ring-1 ring-blue-500/60 bg-blue-50/50 dark:bg-blue-950/25 border-blue-300 dark:border-blue-800 shadow-xs"
                                : "bg-white dark:bg-gray-800/80 border-gray-200 dark:border-gray-700/80 hover:border-gray-300 dark:hover:border-gray-600 hover:bg-gray-50/50"
                            }`}
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              {!isAssemblingViewTicket && (
                                <input
                                  type="checkbox"
                                  checked={isSelected}
                                  onChange={(e) => {
                                    e.stopPropagation();
                                    const isChecked = e.target.checked;
                                    setSelectedSkuIds((prev) =>
                                      isChecked
                                        ? [...prev, s.sku_id]
                                        : prev.filter((id) => id !== s.sku_id),
                                    );
                                  }}
                                  className="h-4 w-4 rounded border-gray-300 dark:border-gray-600 text-blue-600 focus:ring-blue-500 cursor-pointer flex-shrink-0"
                                />
                              )}

                              <div onClick={(e) => e.stopPropagation()}>
                                <SkuThumbnail
                                  src={imageUrl}
                                  alt={productDetails?.sku || `SKU#${s.sku_id}`}
                                />
                              </div>

                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="text-gray-900 dark:text-gray-100 font-bold text-xs tracking-tight">
                                    {productDetails?.sku || `SKU#${s.sku_id}`}
                                  </span>
                                  {productDetails?.unit_of_measure && (
                                    <span className="text-[10px] px-1.5 py-0.2 rounded bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300 font-medium">
                                      {productDetails.unit_of_measure}
                                    </span>
                                  )}
                                </div>
                                {productDetails?.name && (
                                  <p className="text-[11px] text-gray-500 dark:text-gray-400 truncate max-w-[280px] sm:max-w-[420px] mt-0.5">
                                    {productDetails.name}
                                  </p>
                                )}
                              </div>
                            </div>

                            <div className="flex items-center gap-2 flex-shrink-0 ml-3">
                              <span className="text-xs font-bold px-2.5 py-1 rounded-lg bg-gray-100 dark:bg-gray-700/70 text-gray-800 dark:text-gray-200 border border-gray-200/80 dark:border-gray-600">
                                Qty: {s.qty}
                              </span>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>

                  {/* 🔁 MANUFACTURING PLAN LINK (Optional) */}
                  {!isAssemblingViewTicket && (
                    <div className="px-6 py-3.5 bg-gray-50/70 dark:bg-gray-800/40 border-t border-gray-200/80 dark:border-gray-800">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 mb-2.5">
                        <div className="flex items-center gap-1.5">
                          <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                          <span className="text-xs font-semibold text-gray-700 dark:text-gray-300 uppercase tracking-wider">
                            Manufacturing Plan
                          </span>
                          <span className="text-[11px] text-gray-400 font-normal">
                            (Optional Link)
                          </span>
                        </div>

                        {/* Segmented Switch */}
                        <div className="inline-flex p-0.5 bg-gray-200/80 dark:bg-gray-700/80 rounded-lg text-xs font-medium self-start sm:self-auto">
                          <button
                            type="button"
                            onClick={() => setMode("existing")}
                            className={`px-3 py-1 rounded-md transition-all ${
                              mode === "existing"
                                ? "bg-white dark:bg-gray-900 text-blue-600 dark:text-blue-400 font-semibold shadow-sm"
                                : "text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-200"
                            }`}
                          >
                            Existing Plan
                          </button>
                          <button
                            type="button"
                            onClick={() => setMode("new")}
                            className={`px-3 py-1 rounded-md transition-all ${
                              mode === "new"
                                ? "bg-white dark:bg-gray-900 text-blue-600 dark:text-blue-400 font-semibold shadow-sm"
                                : "text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-200"
                            }`}
                          >
                            New Plan
                          </button>
                        </div>
                      </div>

                      {/* Plan Input / Select */}
                      {mode === "existing" ? (
                        <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                          <div className="relative flex-1">
                            <select
                              value={selectedPlanId || ""}
                              onChange={(e) => setSelectedPlanId(Number(e.target.value) || null)}
                              className="w-full border border-gray-300 dark:border-gray-600 rounded-lg px-3 py-1.5 text-xs bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
                            >
                              <option value="">-- Select Existing Plan to Link --</option>
                              {plans.map((plan) => (
                                <option key={plan.id} value={plan.id}>
                                  {plan.plan_name} ({plan.plan_month}/{plan.plan_year})
                                </option>
                              ))}
                            </select>
                          </div>
                          {selectedPlanId && (
                            <span className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium flex items-center gap-1">
                              <CheckCircle2 className="w-3.5 h-3.5" /> Ready to link
                            </span>
                          )}
                        </div>
                      ) : (
                        <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                          <input
                            type="text"
                            value={newPlanName}
                            onChange={(e) => setNewPlanName(e.target.value)}
                            placeholder="Enter new manufacturing plan name..."
                            className="flex-1 border border-gray-300 dark:border-gray-600 rounded-lg px-3 py-1.5 text-xs bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
                          />
                        </div>
                      )}
                    </div>
                  )}

                  {isAssemblingViewTicket && viewTicketId && (
                    <div className="px-6 py-3 border-t border-gray-200 dark:border-gray-800">
                      <AssemblingComponentPanel
                        isComponentSheetDownloaded={Boolean(
                          printTicket?.is_component_sheet_downloaded,
                        )}
                        componentSheetDownloadedAt={
                          printTicket?.component_sheet_downloaded_at
                        }
                        isProductionIssueConfirmed={Boolean(
                          printTicket?.is_production_issue_confirmed,
                        )}
                        productionIssueConfirmedAt={
                          printTicket?.production_issue_confirmed_at
                        }
                        isDownloading={assemblingDownloading}
                        onDownload={() => handleDownloadDeductionSheet(viewTicketId)}
                        isConfirmingProduction={confirmingProductionIssue}
                        onConfirmProduction={handleConfirmProductionIssue}
                      />
                    </div>
                  )}

                  {/* 🔘 FOOTER */}
                  <DialogFooter className="px-6 py-4 bg-gray-50/90 dark:bg-gray-900/90 border-t border-gray-200 dark:border-gray-800 flex flex-col sm:flex-row items-center justify-between gap-3">
                    {/* Left: Label Printing Actions (Available for ALL ticket types) */}
                    <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                      {canPrintSkus && (
                        <Button
                          onClick={handlePrintSkus}
                          disabled={!canPrint}
                          size="sm"
                          className={`h-9 px-3 text-xs font-semibold ${
                            canPrint
                              ? "bg-blue-600 hover:bg-blue-700 text-white shadow-sm"
                              : "bg-gray-200 dark:bg-gray-800 text-gray-400 cursor-not-allowed"
                          }`}
                          title={
                            !canPrint
                              ? "No sent quantity to print sheet"
                              : "Print production sheet"
                          }
                        >
                          <Printer className="w-3.5 h-3.5 mr-1.5" />
                          Print Sheet
                        </Button>
                      )}

                      <Button
                        onClick={handlePrintEanLabels}
                        disabled={selectedSkuIds.length === 0 || isPrintingLabels !== null}
                        size="sm"
                        className="h-9 px-3.5 text-xs font-semibold bg-purple-600 hover:bg-purple-700 text-white shadow-sm transition-all"
                      >
                        {isPrintingLabels === "ean" ? (
                          <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                        ) : (
                          <Barcode className="w-3.5 h-3.5 mr-1.5" />
                        )}
                        Print EAN {selectedSkuIds.length > 0 ? `(${selectedSkuIds.length})` : ""}
                      </Button>

                      <Button
                        onClick={handlePrintSampleLabels}
                        disabled={selectedSkuIds.length === 0 || isPrintingLabels !== null}
                        size="sm"
                        className="h-9 px-3.5 text-xs font-semibold bg-amber-600 hover:bg-amber-700 text-white shadow-sm transition-all"
                        title="Print Sample Label"
                      >
                        {isPrintingLabels === "sample" ? (
                          <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                        ) : (
                          <Sparkles className="w-3.5 h-3.5 mr-1.5" />
                        )}
                        Sample Barcode {selectedSkuIds.length > 0 ? `(${selectedSkuIds.length})` : ""}
                      </Button>

                      <Button
                        onClick={handlePrintGeneralLabels}
                        disabled={selectedSkuIds.length === 0 || isPrintingLabels !== null}
                        size="sm"
                        className="h-9 px-3.5 text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm transition-all"
                      >
                        {isPrintingLabels === "general" ? (
                          <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                        ) : (
                          <Tag className="w-3.5 h-3.5 mr-1.5" />
                        )}
                        Print General {selectedSkuIds.length > 0 ? `(${selectedSkuIds.length})` : ""}
                      </Button>
                    </div>

                    {/* Right: Plan Sync & Close actions */}
                    <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
                      {!isAssemblingViewTicket && (
                        <Button
                          onClick={handleSkuSync}
                          disabled={
                            isSubmitting ||
                            selectedSkuIds.length === 0 ||
                            (mode === "existing" && !selectedPlanId) ||
                            (mode === "new" && !newPlanName.trim())
                          }
                          size="sm"
                          className="h-9 px-4 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm transition-all"
                        >
                          {isSubmitting ? (
                            <>
                              <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                              Syncing...
                            </>
                          ) : (
                            <>
                              <ArrowUpDown className="w-3.5 h-3.5 mr-1.5" />
                              {mode === "new" ? "Create & Sync" : "Sync Plan"}
                            </>
                          )}
                        </Button>
                      )}

                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setSkuViewDialogOpen(false)}
                        className="h-9 px-4 text-xs font-semibold bg-white dark:bg-gray-800 hover:bg-gray-100 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-200 border-gray-300 dark:border-gray-600"
                      >
                        Close
                      </Button>
                    </div>
                  </DialogFooter>
                </>
              );
            })()}
          </DialogContent>
          )}
        </Dialog>

        {/* ✳️ Missing Bin Dialog — stacked above the View SKU dialog */}
        <MissingBinDialog
          open={missingBinDialogOpen}
          onClose={() => {
            if (!missingBinSubmitting) setMissingBinDialogOpen(false);
          }}
          skus={missingBinSkus}
          values={missingBinValues}
          onChange={(skuId, value) =>
            setMissingBinValues((prev) => ({ ...prev, [skuId]: value }))
          }
          isSubmitting={missingBinSubmitting}
          onSubmit={handleMissingBinSubmit}
        />

        {/* ✳️ Missing Bin Dialog — bundle received-qty flow, stacked above
            the Add Completion Qty dialog */}
        <MissingBinDialog
          open={bundleQtyMissingBinDialogOpen}
          onClose={() => {
            if (!bundleQtyMissingBinSubmitting) {
              setBundleQtyMissingBinDialogOpen(false);
              setPendingBundleQtyPayload(null);
            }
          }}
          skus={bundleQtyMissingBinSkus}
          values={bundleQtyMissingBinValues}
          onChange={(skuId, value) =>
            setBundleQtyMissingBinValues((prev) => ({ ...prev, [skuId]: value }))
          }
          isSubmitting={bundleQtyMissingBinSubmitting}
          onSubmit={handleBundleQtyMissingBinSubmit}
        />

        {/* ✳️ Follow-on Remark Modal */}
        <Dialog open={followOnOpen} onOpenChange={setFollowOnOpen}>
          <DialogContent className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl shadow-xl max-w-md">
            <DialogTitle className="text-lg font-semibold text-gray-900 dark:text-gray-100">
              Add Follow-on Remark
              <p className="text-xs text-blue-500 mt-1">
                Ticket #{selectedTicket?.project_id}
              </p>
            </DialogTitle>

            <div className="mt-4">
              <textarea
                className="w-full p-3 text-sm border rounded-lg bg-gray-50 dark:bg-gray-800 dark:border-gray-700 focus:ring-2 focus:ring-blue-500 outline-none min-h-[120px]"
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
                disabled={isSubmitting || !newRemark.trim()}
                className="flex-1 bg-blue-600 hover:bg-blue-700 text-white"
              >
                {isSubmitting ? "Saving..." : "Save Remark"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Dialog
          open={completionViewDialogOpen}
          onOpenChange={setCompletionViewDialogOpen}
        >
          {completionViewDialogOpen && (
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
                console.log("imageUrl", imageUrl);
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
                                className="w-7 h-7 rounded object-cover border border-purple-400/60 dark:border-purple-500/60 flex-shrink-0 cursor-zoom-in"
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
                            width="15"
                            height="15"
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

                    <div className="flex items-center gap-2 flex-shrink-0">
                      {s.product_tally_voucher_no && (
                        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-purple-100 text-purple-800 dark:bg-purple-900/50 dark:text-purple-200 border border-purple-200 dark:border-purple-800 font-semibold">
                          Voucher: {s.product_tally_voucher_no}
                        </span>
                      )}
                      <span className="text-purple-700 dark:text-purple-300 font-semibold">
                        Qty: {s.qty}
                      </span>
                    </div>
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
          )}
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

        {/* Existing SKU editor */}
        <SkuQtyEditor
          open={skuDialogOpen}
          onClose={() => {
            setSkuDialogError(null); // clear error on close
            setSkuDialogOpen(false);
          }}
          allSkus={skuDialogSkus}
          initialValues={editingSkus}
          onSave={handleSaveSkus}
          errorMessage={skuDialogError} // ⬅ NEW PROP
        />

        {/* ✅ Export SKU Price Dialog — chains after SkuQtyEditor save */}
        <ExportSkuPriceDialog
          open={exportPriceDialogOpen}
          onClose={() => setExportPriceDialogOpen(false)}
          allSkus={allSkus}
          skuItems={exportPriceSkus}
          existingItems={existingExportItems}
          existingCourierCharges={existingCourierCharges}
          currency={exportPriceCurrency}
          isLoading={exportPriceLoading}
          onSave={handleSaveExportPrices}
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
              onSave={handleSaveCompletionSkus}
              onUnlock={handleUnlockCompletionTicket}
              initialIsFinal={initialIsFinal}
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
                                  if (!timestamp || timestamp === "N/A")
                                    return "N/A";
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
      </div>

      {/* ═══════════════════════════════════════════════════════════════════
          ✅ WareHouse SKU Deadline Planning Dashboard Dialog
          Pivot: SKU (rows) × Effective Deadline (columns) → Combined Qty
          ═══════════════════════════════════════════════════════════════════ */}
      {/* ═══════════════════════════════════════════════════════════════════
          ✅ WareHouse SKU Deadline Planning Dashboard Dialog (Executive View)
          Pivot: SKU (rows) × Effective Deadline (columns) → Combined Qty
          ═══════════════════════════════════════════════════════════════════ */}
      <Dialog open={whDashOpen} onOpenChange={setWhDashOpen}>
        {whDashOpen && (
          <DialogContent className="bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl w-[98vw] max-w-[1450px] max-h-[92vh] flex flex-col p-0 overflow-hidden [&>button]:text-slate-400 [&>button:hover]:text-white [&>button]:top-4 [&>button]:right-5 [&>button]:h-8 [&>button]:w-8 [&>button]:flex [&>button]:items-center [&>button]:justify-center [&>button]:rounded-lg [&>button]:bg-white/10 [&>button:hover]:bg-white/20 [&>button]:border [&>button]:border-white/10 [&>button]:transition-all">
          {(() => {
            // ── 1. Collect WareHouse (Bulk-Ond) open tickets ──────────────
            const whTickets = statusTickets.filter(
              (t) =>
                (t.ticket_type === "Bulk-Ond" ||
                  t.ticket_type?.toLowerCase() === "bulk-ond") &&
                ["Accepted", "Raised"].includes(t.status),
            );

            // ── 2. Build pivot: skuId → deadline → combined qty + completion ─
            // effective deadline = revised_deadline ?? deadline_date ?? "No Deadline"
            const pivot: Record<number, Record<string, { qty: number; completionQty: number; ticketIds: number[] }>> = {};
            const deadlineSet = new Set<string>();
            // Per-SKU totals across all deadlines (for the SKU column progress bar)
            const skuCompletion: Record<number, { planned: number; completed: number }> = {};

            for (const ticket of whTickets) {
              const effDeadline =
                ticket.revised_deadline
                  ? toISODate(ticket.revised_deadline)
                  : ticket.deadline_date
                  ? toISODate(ticket.deadline_date)
                  : "No Deadline";

              deadlineSet.add(effDeadline);

              for (const sku of ticket.skus) {
                if (!pivot[sku.sku_id]) pivot[sku.sku_id] = {};
                if (!pivot[sku.sku_id][effDeadline]) {
                  pivot[sku.sku_id][effDeadline] = { qty: 0, completionQty: 0, ticketIds: [] };
                }
                pivot[sku.sku_id][effDeadline].qty += sku.qty || 0;
                pivot[sku.sku_id][effDeadline].completionQty += sku.completion_qty || 0;
                if (!pivot[sku.sku_id][effDeadline].ticketIds.includes(ticket.project_id)) {
                  pivot[sku.sku_id][effDeadline].ticketIds.push(ticket.project_id);
                }
                // Accumulate overall per-SKU completion
                if (!skuCompletion[sku.sku_id]) skuCompletion[sku.sku_id] = { planned: 0, completed: 0 };
                skuCompletion[sku.sku_id].planned += sku.qty || 0;
                skuCompletion[sku.sku_id].completed += sku.completion_qty || 0;
              }
            }

            // ── 3. Sort deadline columns chronologically ──────────────────
            const sortedDeadlines = [...deadlineSet].sort((a, b) => {
              if (a === "No Deadline") return 1;
              if (b === "No Deadline") return -1;
              return new Date(a).getTime() - new Date(b).getTime();
            });

            const allSkuIds = Object.keys(pivot).map(Number);

            // ── 4. Deadline column metadata ───────────────────────────────
            const today = new Date();
            today.setHours(0, 0, 0, 0);

            const getDeadlineMeta = (dl: string) => {
              if (dl === "No Deadline") return { label: "No Deadline", dayName: "Unset", status: "none" as const, daysFromNow: Infinity };
              const d = new Date(dl);
              d.setHours(0, 0, 0, 0);
              const diff = Math.round((d.getTime() - today.getTime()) / 86400000);
              const status =
                diff < 0 ? ("overdue" as const) :
                diff === 0 ? ("today" as const) :
                ("upcoming" as const);
              const label = d.toLocaleDateString("en-IN", { day: "2-digit", month: "short" });
              const dayName = d.toLocaleDateString("en-IN", { weekday: "short" });
              return { label, dayName, status, daysFromNow: diff };
            };

            // Totals across all SKUs
            const deadlineTotals: Record<string, number> = {};
            for (const dl of sortedDeadlines) {
              deadlineTotals[dl] = allSkuIds.reduce((sum, sid) => sum + (pivot[sid]?.[dl]?.qty || 0), 0);
            }
            const grandTotal = Object.values(deadlineTotals).reduce((a, b) => a + b, 0);

            const overdueQty = sortedDeadlines
              .filter((dl) => getDeadlineMeta(dl).status === "overdue")
              .reduce((sum, dl) => sum + deadlineTotals[dl], 0);
            const todayQty = sortedDeadlines
              .filter((dl) => getDeadlineMeta(dl).status === "today")
              .reduce((sum, dl) => sum + deadlineTotals[dl], 0);
            const upcomingQty = sortedDeadlines
              .filter((dl) => getDeadlineMeta(dl).status === "upcoming")
              .reduce((sum, dl) => sum + deadlineTotals[dl], 0);

            // Overdue and Today SKU counts
            const overdueSkuCount = allSkuIds.filter((sid) =>
              sortedDeadlines.some((dl) => getDeadlineMeta(dl).status === "overdue" && (pivot[sid]?.[dl]?.qty || 0) > 0)
            ).length;
            const todaySkuCount = allSkuIds.filter((sid) =>
              sortedDeadlines.some((dl) => getDeadlineMeta(dl).status === "today" && (pivot[sid]?.[dl]?.qty || 0) > 0)
            ).length;
            const upcomingSkuCount = allSkuIds.filter((sid) =>
              sortedDeadlines.some((dl) => getDeadlineMeta(dl).status === "upcoming" && (pivot[sid]?.[dl]?.qty || 0) > 0)
            ).length;

            // ── 5. Search & Filter & Sort ─────────────────────────────────
            let filteredSkuIds = allSkuIds.filter((sid) => {
              const product = allSkus.find((p) => p.id === sid);
              const skuCode = (product?.sku || `SKU#${sid}`).toLowerCase();
              const prodName = (product?.product_name || product?.category_name || "").toLowerCase();
              const q = whSearchQuery.trim().toLowerCase();
              if (q && !skuCode.includes(q) && !prodName.includes(q)) return false;

              if (whFilterView === "overdue") {
                return sortedDeadlines.some(
                  (dl) => getDeadlineMeta(dl).status === "overdue" && (pivot[sid]?.[dl]?.qty || 0) > 0,
                );
              }
              if (whFilterView === "today") {
                return sortedDeadlines.some(
                  (dl) => getDeadlineMeta(dl).status === "today" && (pivot[sid]?.[dl]?.qty || 0) > 0,
                );
              }
              if (whFilterView === "upcoming") {
                return sortedDeadlines.some(
                  (dl) => getDeadlineMeta(dl).status === "upcoming" && (pivot[sid]?.[dl]?.qty || 0) > 0,
                );
              }
              return true;
            });

            // Sorting
            filteredSkuIds.sort((a, b) => {
              if (whSortBy === "qty") {
                const totalA = sortedDeadlines.reduce((s, dl) => s + (pivot[a]?.[dl]?.qty || 0), 0);
                const totalB = sortedDeadlines.reduce((s, dl) => s + (pivot[b]?.[dl]?.qty || 0), 0);
                return totalB - totalA;
              } else {
                const skuA = allSkus.find((p) => p.id === a)?.sku || `SKU#${a}`;
                const skuB = allSkus.find((p) => p.id === b)?.sku || `SKU#${b}`;
                return skuA.localeCompare(skuB);
              }
            });

            // CSV Export Handler
            const handleExportCSV = () => {
              try {
                const headers = [
                  "SKU Code",
                  "Product Name",
                  "UOM",
                  ...sortedDeadlines.map((dl) => {
                    if (dl === "No Deadline") return "No Deadline";
                    const d = new Date(dl);
                    return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
                  }),
                  "Total Planned Qty",
                ];

                const rows = filteredSkuIds.map((sid) => {
                  const p = allSkus.find((x) => x.id === sid);
                  const skuCode = `"${(p?.sku || `SKU#${sid}`).replace(/"/g, '""')}"`;
                  const name = `"${(p?.product_name || p?.category_name || "N/A").replace(/"/g, '""')}"`;
                  const uom = `"${(p?.unit_of_measure || "PCS").replace(/"/g, '""')}"`;
                  const cells = sortedDeadlines.map((dl) => pivot[sid]?.[dl]?.qty || 0);
                  const rowTotal = sortedDeadlines.reduce((s, dl) => s + (pivot[sid]?.[dl]?.qty || 0), 0);
                  return [skuCode, name, uom, ...cells, rowTotal].join(",");
                });

                const totalRow = [
                  '"TOTAL CONSOLIDATED"',
                  '""',
                  '""',
                  ...sortedDeadlines.map((dl) => deadlineTotals[dl] || 0),
                  grandTotal,
                ].join(",");

                const csvContent =
                  "data:text/csv;charset=utf-8,\uFEFF" +
                  [headers.join(","), ...rows, totalRow].join("\r\n");
                const encodedUri = encodeURI(csvContent);
                const link = document.createElement("a");
                link.setAttribute("href", encodedUri);
                link.setAttribute(
                  "download",
                  `Warehouse_SKU_Planning_Matrix_${new Date().toISOString().slice(0, 10)}.csv`,
                );
                document.body.appendChild(link);
                link.click();
                document.body.removeChild(link);
                toast.success("Executive matrix exported successfully");
              } catch (e) {
                toast.error("Failed to export matrix");
              }
            };

            // ── Captures full detailed matrix with optional row chunking to prevent tall blurry images ──
            const captureFullMatrixDataUrl = async (rowSlice?: [number, number]): Promise<string> => {
              const container = matrixContainerRef.current;
              if (!container) throw new Error("Matrix container is not available");

              const scrollContainer = (container.querySelector("[data-matrix-scroll]") ||
                container.querySelector(".overflow-auto")) as HTMLElement | null;
              const tableElement = (container.querySelector("[data-matrix-table]") ||
                container.querySelector("table")) as HTMLElement | null;

              const modalFooter = container.querySelector("[data-matrix-footer]") as HTMLElement | null;

              const prevContainerWidth = container.style.width;
              const prevContainerHeight = container.style.height;
              const prevContainerMaxHeight = container.style.maxHeight;
              const prevContainerOverflow = container.style.overflow;

              const prevScrollWidth = scrollContainer ? scrollContainer.style.width : "";
              const prevScrollHeight = scrollContainer ? scrollContainer.style.height : "";
              const prevScrollMaxHeight = scrollContainer ? scrollContainer.style.maxHeight : "";
              const prevScrollOverflow = scrollContainer ? scrollContainer.style.overflow : "";

              const prevFooterDisplay =
                modalFooter && modalFooter !== container.firstElementChild
                  ? modalFooter.style.display
                  : "";

              // Save sticky elements so they sit in natural flow during capture
              const stickyElements = Array.from(container.querySelectorAll<HTMLElement>(".sticky"));
              const prevStickyPositions = stickyElements.map((el) => el.style.position);

              // Row filtering if rowSlice is specified (Part 1 vs Part 2)
              const tbody = tableElement?.querySelector("tbody");
              const allRows = tbody ? Array.from(tbody.querySelectorAll("tr")) : [];
              const skuRows = allRows.slice(0, Math.max(0, allRows.length - 1)); // exclude bottom TOTAL DEMAND row
              const prevRowDisplays = skuRows.map((r) => r.style.display);

              if (rowSlice && skuRows.length > 0) {
                const [startIdx, endIdx] = rowSlice;
                skuRows.forEach((r, idx) => {
                  r.style.display = idx >= startIdx && idx < endIdx ? "" : "none";
                });
              }

              try {
                // Calculate full unrolled width to capture all date columns & Consolidated Total
                const contentWidth = Math.max(
                  tableElement?.scrollWidth || 0,
                  scrollContainer?.scrollWidth || 0,
                  container.scrollWidth || 0,
                  1380,
                );

                // Fully expand container and scroll area
                container.style.width = `${contentWidth}px`;
                container.style.height = "auto";
                container.style.maxHeight = "none";
                container.style.overflow = "visible";

                if (scrollContainer) {
                  scrollContainer.style.width = `${contentWidth}px`;
                  scrollContainer.style.height = "auto";
                  scrollContainer.style.maxHeight = "none";
                  scrollContainer.style.overflow = "visible";
                }

                // Temporarily disable sticky positioning so Total Demand row and headers sit in exact natural layout
                stickyElements.forEach((el) => {
                  el.style.position = "static";
                });

                // Hide the modal footer ("Export Spreadsheet" & "Close" buttons) from the exported snapshot
                if (modalFooter && modalFooter !== container.firstElementChild) {
                  modalFooter.style.display = "none";
                }

                // Short delay to allow layout engine to recalculate full expanded DOM
                await new Promise((resolve) => setTimeout(resolve, 150));

                return await toJpeg(container, {
                  quality: 0.95,
                  pixelRatio: 2,
                  backgroundColor: "#020617",
                  skipFonts: true,
                  cacheBust: false,
                  imagePlaceholder:
                    "data:image/svg+xml;charset=utf-8,%3Csvg xmlns='http://www.w3.org/2000/svg' width='36' height='36' fill='%2364748b' viewBox='0 0 24 24'%3E%3Cpath d='M21 16.5c0 .38-.21.71-.53.88l-7.9 4.44c-.16.12-.36.18-.57.18s-.41-.06-.57-.18l-7.9-4.44A.991.991 0 0 1 3 16.5v-9c0-.38.21-.71.53-.88l7.9-4.44c.16-.12.36-.18.57-.18s.41.06.57.18l7.9 4.44c.32.17.53.5.53.88v9z'/%3E%3C/svg%3E",
                  onImageErrorHandler: () => "",
                });
              } finally {
                // Restore sku row displays
                skuRows.forEach((r, idx) => {
                  r.style.display = prevRowDisplays[idx] || "";
                });

                // Restore sticky element positioning
                stickyElements.forEach((el, idx) => {
                  el.style.position = prevStickyPositions[idx];
                });

                // Immediately restore the modal's original scrollable layout
                container.style.width = prevContainerWidth;
                container.style.height = prevContainerHeight;
                container.style.maxHeight = prevContainerMaxHeight;
                container.style.overflow = prevContainerOverflow;

                if (scrollContainer) {
                  scrollContainer.style.width = prevScrollWidth;
                  scrollContainer.style.height = prevScrollHeight;
                  scrollContainer.style.maxHeight = prevScrollMaxHeight;
                  scrollContainer.style.overflow = prevScrollOverflow;
                }

                if (modalFooter && modalFooter !== container.firstElementChild) {
                  modalFooter.style.display = prevFooterDisplay;
                }
              }
            };

            // ── Captures ONLY Header + Date Column Headers + Bottom Total Demand (compact Executive Summary) ──
            const captureSummaryMatrixDataUrl = async (): Promise<string> => {
              const container = matrixContainerRef.current;
              if (!container) throw new Error("Matrix container is not available");

              const tableElement = (container.querySelector("[data-matrix-table]") ||
                container.querySelector("table")) as HTMLTableElement | null;
              if (!tableElement || filteredSkuIds.length === 0) {
                throw new Error("No SKU matrix data is currently loaded to capture");
              }

              const thead = tableElement.querySelector("thead");
              const tbody = tableElement.querySelector("tbody");
              if (!thead || !tbody) {
                throw new Error("Matrix table structure is incomplete");
              }

              const allRows = Array.from(tbody.querySelectorAll("tr"));
              const totalDemandRow = allRows[allRows.length - 1];
              if (!totalDemandRow) {
                throw new Error("Total Demand summary row not found");
              }

              const headerEl = (container.querySelector("[data-matrix-header]") ||
                container.querySelector(".bg-slate-950")) as HTMLElement | null;
              if (!headerEl) {
                throw new Error("Header element not found");
              }

              // Compute clean capture width (minimum 1200px to accommodate all date columns)
              const contentWidth = Math.max(
                tableElement.scrollWidth || 0,
                tableElement.offsetWidth || 0,
                container.scrollWidth || 0,
                1200,
              );

              // 1. Create an offscreen host behind the page viewport (z-index: -9999)
              const offscreenHost = document.createElement("div");
              offscreenHost.style.position = "fixed";
              offscreenHost.style.left = "0px";
              offscreenHost.style.top = "0px";
              offscreenHost.style.width = `${contentWidth}px`;
              offscreenHost.style.zIndex = "-9999";
              offscreenHost.style.pointerEvents = "none";
              offscreenHost.style.overflow = "hidden";

              // 2. Create the summaryCard at standard relative position (left: 0, top: 0)
              const summaryCard = document.createElement("div");
              summaryCard.className =
                "dark flex flex-col overflow-hidden bg-slate-950 text-white font-sans";
              summaryCard.style.position = "relative";
              summaryCard.style.left = "0px";
              summaryCard.style.top = "0px";
              summaryCard.style.width = `${contentWidth}px`;
              summaryCard.style.backgroundColor = "#020617";
              offscreenHost.appendChild(summaryCard);

              // 3. Clone the Header (Title + KPI strip)
              const clonedHeader = headerEl.cloneNode(true) as HTMLElement;
              // Remove action buttons (Summary, Full Matrix, WhatsApp, Export) so the snapshot card is a clean executive banner
              const buttonsContainer =
                clonedHeader.querySelector(".flex.items-center.gap-2.mr-8") ||
                clonedHeader.querySelector(".flex.items-center.gap-2");
              if (buttonsContainer) {
                Array.from(buttonsContainer.children).forEach((child) => {
                  if (child.tagName === "BUTTON") {
                    child.remove();
                  }
                });
              }
              // Ensure KPI strip is always displayed in snapshot
              const kpiStrip = clonedHeader.querySelector(".bg-slate-900.border.border-slate-800");
              if (kpiStrip) {
                kpiStrip.classList.remove("hidden");
                kpiStrip.classList.add("flex");
              }
              summaryCard.appendChild(clonedHeader);

              // 4. Build a compact table containing ONLY thead + totalDemandRow
              const summaryTableWrapper = document.createElement("div");
              summaryTableWrapper.className = "p-4 bg-slate-900/40";

              const summaryTableContainer = document.createElement("div");
              summaryTableContainer.className =
                "border border-slate-800 rounded-xl overflow-hidden shadow-xl bg-slate-950";
              summaryTableContainer.style.width = "100%";

              const summaryTable = document.createElement("table");
              summaryTable.className = "w-full border-collapse text-left text-xs min-w-max";
              summaryTable.style.width = "100%";

              // Clone thead and reset sticky positioning
              const clonedThead = thead.cloneNode(true) as HTMLElement;
              clonedThead.style.position = "static";
              clonedThead.querySelectorAll<HTMLElement>(".sticky").forEach((el) => {
                el.style.position = "static";
              });

              // Synchronize exact column widths from rendered table
              const originalThs = Array.from(thead.querySelectorAll("th"));
              const clonedThs = Array.from(clonedThead.querySelectorAll("th"));
              originalThs.forEach((th, idx) => {
                if (clonedThs[idx]) {
                  const w = th.getBoundingClientRect().width;
                  if (w > 0) {
                    clonedThs[idx].style.width = `${w}px`;
                  }
                }
              });
              summaryTable.appendChild(clonedThead);

              // Clone tbody containing strictly the Total Demand summary row
              const summaryTbody = document.createElement("tbody");
              summaryTbody.className = "divide-y divide-slate-800";
              const clonedTotalRow = totalDemandRow.cloneNode(true) as HTMLElement;
              clonedTotalRow.style.position = "static";
              clonedTotalRow.querySelectorAll<HTMLElement>(".sticky").forEach((el) => {
                el.style.position = "static";
              });

              // Synchronize exact cell widths from rendered row
              const originalTds = Array.from(totalDemandRow.querySelectorAll("td"));
              const clonedTds = Array.from(clonedTotalRow.querySelectorAll("td"));
              originalTds.forEach((td, idx) => {
                if (clonedTds[idx]) {
                  const w = td.getBoundingClientRect().width;
                  if (w > 0) {
                    clonedTds[idx].style.width = `${w}px`;
                  }
                }
              });
              summaryTbody.appendChild(clonedTotalRow);
              summaryTable.appendChild(summaryTbody);

              summaryTableContainer.appendChild(summaryTable);
              summaryTableWrapper.appendChild(summaryTableContainer);
              summaryCard.appendChild(summaryTableWrapper);

              // 5. Append host offscreen to document body so layout & styles resolve
              document.body.appendChild(offscreenHost);

              try {
                // Short delay for layout computation
                await new Promise((resolve) => setTimeout(resolve, 80));

                return await toJpeg(summaryCard, {
                  quality: 0.95,
                  pixelRatio: 2,
                  backgroundColor: "#020617",
                  skipFonts: true,
                  cacheBust: false,
                  style: {
                    position: "relative",
                    left: "0",
                    top: "0",
                    margin: "0",
                  },
                });
              } finally {
                offscreenHost.remove();
              }
            };

            const handleDownloadSummarySnapshot = async () => {
              if (!matrixContainerRef.current) return;
              if (filteredSkuIds.length === 0) {
                toast.warning("No SKU data available to snapshot.");
                return;
              }
              setIsCapturingMatrix(true);
              toast.info("📸 Generating Executive Summary snapshot (Header + Total Demand)...");
              try {
                const dataUrl = await captureSummaryMatrixDataUrl();
                const link = document.createElement("a");
                link.download = `Warehouse_Planning_Matrix_Summary_${new Date().toISOString().slice(0, 10)}.jpeg`;
                link.href = dataUrl;
                link.click();
                toast.success("📸 Executive Summary snapshot downloaded!");
              } catch (err: any) {
                console.error("Failed to capture summary snapshot:", err);
                toast.error(err?.message || "Failed to capture summary snapshot");
              } finally {
                setIsCapturingMatrix(false);
              }
            };

            const handleDownloadMatrixSnapshot = async () => {
              if (!matrixContainerRef.current) return;
              if (filteredSkuIds.length === 0) {
                toast.warning("No SKU data available to snapshot.");
                return;
              }
              setIsCapturingMatrix(true);
              toast.info("📸 Generating combined full-matrix snapshot (all SKUs + Total Demand)...");
              try {
                const dataUrl = await captureFullMatrixDataUrl();
                const link = document.createElement("a");
                link.download = `Warehouse_Planning_Matrix_Full_${new Date().toISOString().slice(0, 10)}.jpeg`;
                link.href = dataUrl;
                link.click();
                toast.success("📸 Full Planning Matrix snapshot downloaded!");
              } catch (err: any) {
                console.error("Failed to capture snapshot:", err);
                toast.error(err?.message || "Failed to capture snapshot");
              } finally {
                setIsCapturingMatrix(false);
              }
            };

            const handleSendMatrixWhatsApp = async () => {
              if (filteredSkuIds.length === 0) {
                toast.warning("No SKU data available to snapshot.");
                return;
              }
              setIsCapturingMatrix(true);
              toast.info("🚀 Triggering high-resolution WhatsApp Planning Matrix alert...");
              try {
                // Primary: Trigger the server-side cron endpoint with live DB data and high-DPI rendering
                const res = await TicketServices.triggerPlanningMatrixWhatsApp();
                toast.success(
                  `✅ Executive Summary & SKU Breakdown alert dispatched to WhatsApp! (${res?.skus_included || allSkuIds.length} SKUs across ${res?.tickets_included || whTickets.length} tickets)`,
                );
              } catch (serverErr: any) {
                console.warn("Backend matrix trigger failed, attempting client snapshot fallback:", serverErr);
                toast.info("📸 Capturing client-side snapshots for WhatsApp...");
                try {
                  const summaryDataUrl = await captureSummaryMatrixDataUrl();

                  const todayFormatted = new Date().toLocaleDateString("en-GB", {
                    day: "2-digit",
                    month: "short",
                    year: "numeric",
                  });

                  const summaryCaption =
                    `@all 📊 *Warehouse SKU Planning Matrix — Executive Summary* (${todayFormatted})\n\n` +
                    `📦 Total Demand: ${grandTotal.toLocaleString()} pcs (${allSkuIds.length} SKUs · ${whTickets.length} tickets)\n` +
                    (overdueQty > 0 ? `⚡ Overdue: ${overdueQty.toLocaleString()} pcs\n` : "") +
                    (todayQty > 0 ? `⏰ Today: ${todayQty.toLocaleString()} pcs\n` : "") +
                    `📅 Upcoming: ${upcomingQty.toLocaleString()} pcs\n\n` +
                    `_Executive Summary from HDC Procurement System_`;

                  const imagesToSend: Array<{ image_base64: string; caption: string }> = [
                    {
                      image_base64: summaryDataUrl,
                      caption: summaryCaption,
                    },
                  ];

                  if (filteredSkuIds.length <= 22) {
                    const fullDataUrl = await captureFullMatrixDataUrl();
                    const fullCaption =
                      `@all 📋 *Warehouse SKU Planning Matrix — Full SKU Breakdown* (${todayFormatted})\n\n` +
                      `Detailed packing and assembly schedule for all ${allSkuIds.length} SKUs across ${whTickets.length} active tickets.\n\n` +
                      `_Generated from HDC Procurement System_`;
                    imagesToSend.push({
                      image_base64: fullDataUrl,
                      caption: fullCaption,
                    });
                  } else {
                    // Part 1 (Top 22 SKUs)
                    const part1DataUrl = await captureFullMatrixDataUrl([0, 22]);
                    const p1Caption =
                      `@all 📋 *Warehouse SKU Planning Matrix — Detailed Breakdown (Part 1 of 2: SKUs 1–22)* (${todayFormatted})\n\n` +
                      `Showing Top Priority SKUs 1 to 22 of ${allSkuIds.length} total SKUs.\n\n` +
                      `_Generated from HDC Procurement System_`;
                    imagesToSend.push({
                      image_base64: part1DataUrl,
                      caption: p1Caption,
                    });

                    // Part 2 (Remaining SKUs 23 to end)
                    const part2DataUrl = await captureFullMatrixDataUrl([22, filteredSkuIds.length]);
                    const p2Caption =
                      `@all 📋 *Warehouse SKU Planning Matrix — Detailed Breakdown (Part 2 of 2: SKUs 23–${allSkuIds.length})* (${todayFormatted})\n\n` +
                      `Showing Remaining SKUs 23 to ${allSkuIds.length}.\n\n` +
                      `_Generated from HDC Procurement System_`;
                    imagesToSend.push({
                      image_base64: part2DataUrl,
                      caption: p2Caption,
                    });
                  }

                  const res = await TicketServices.sendMatrixSnapshotWhatsApp({
                    images: imagesToSend,
                    targets: ["120363428680333033@g.us"],
                  });

                  if (res?.data?.openwa_success !== false) {
                    toast.success("✅ Executive Summary & Full Matrix sent to WhatsApp group as separate images!");
                  } else {
                    toast.warning("Snapshots saved, but WhatsApp dispatch may have failed (check OpenWA connection).");
                  }
                } catch (fallbackErr: any) {
                  console.error("Failed to send WhatsApp snapshot:", fallbackErr);
                  toast.error(
                    fallbackErr?.body?.message || fallbackErr?.message || "Failed to send snapshot to WhatsApp",
                  );
                }
              } finally {
                setIsCapturingMatrix(false);
              }
            };

            return (
              <div ref={matrixContainerRef} className="flex flex-col overflow-hidden" style={{ height: "min(92vh, 100%)" }}>
                {/* ── Compact Header ── */}
                <div data-matrix-header className="bg-slate-950 text-white px-5 py-3 relative border-b border-slate-800 flex-shrink-0">
                  <div className="absolute top-0 left-0 right-0 h-0.5 bg-gradient-to-r from-blue-500 via-indigo-500 to-emerald-400" />
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-lg bg-indigo-500/20 border border-indigo-400/30 flex items-center justify-center flex-shrink-0">
                        <BarChart3 className="w-4 h-4 text-indigo-400" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <DialogTitle className="text-sm font-bold tracking-tight text-white">
                            Warehouse SKU Planning Matrix
                          </DialogTitle>
                          <span className="text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">Executive</span>
                        </div>
                        <p className="text-[10px] text-slate-400">Effective Deadline · Packing &amp; Assembly Schedule</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 mr-8">
                      {/* Inline KPI strip */}
                      <div className="hidden md:flex items-center gap-3 px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-[11px]">
                        <span className="text-slate-400">Total:</span>
                        <span className="font-black text-white">{grandTotal.toLocaleString()}</span>
                        <span className="w-px h-3 bg-slate-700" />
                        {overdueQty > 0 && <><span className="font-black text-red-400">{overdueQty.toLocaleString()}</span><span className="text-red-400/70">overdue</span><span className="w-px h-3 bg-slate-700" /></>}
                        {todayQty > 0 && <><span className="font-black text-amber-400">{todayQty.toLocaleString()}</span><span className="text-amber-400/70">today</span><span className="w-px h-3 bg-slate-700" /></>}
                        <span className="font-black text-emerald-400">{upcomingQty.toLocaleString()}</span><span className="text-emerald-400/70">upcoming</span>
                        <span className="w-px h-3 bg-slate-700" />
                        <span className="text-slate-400">{allSkuIds.length} SKUs · {whTickets.length} tickets</span>
                      </div>

                      {/* Download Executive Summary (Header + Total Demand) */}
                      <button
                        onClick={handleDownloadSummarySnapshot}
                        disabled={isCapturingMatrix}
                        title="Download compact Executive Summary snapshot (Header + Total Demand)"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-950/80 hover:bg-indigo-900 border border-indigo-700/60 text-indigo-200 hover:text-white text-[11px] font-semibold transition-all cursor-pointer disabled:opacity-50 shadow-xs"
                      >
                        <Camera className="w-3 h-3 text-indigo-400" />
                        Summary
                      </button>

                      {/* Download Full Matrix */}
                      <button
                        onClick={handleDownloadMatrixSnapshot}
                        disabled={isCapturingMatrix}
                        title="Download full detailed Planning Matrix snapshot (all SKUs + Total Demand)"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white text-[11px] font-semibold transition-all cursor-pointer disabled:opacity-50"
                      >
                        <Camera className="w-3 h-3 text-slate-300" />
                        Full Matrix
                      </button>

                      {/* Send to WhatsApp (Both Summary & Full Matrix sent as separate images) */}
                      <button
                        onClick={handleSendMatrixWhatsApp}
                        disabled={isCapturingMatrix}
                        title="Send Executive Summary & Full Matrix snapshots as separate images to WhatsApp group"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold transition-all cursor-pointer shadow-sm hover:shadow-emerald-500/20 disabled:opacity-50"
                      >
                        {isCapturingMatrix ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <Send className="w-3 h-3" />
                        )}
                        Send to WhatsApp
                      </button>

                      <button
                        onClick={handleExportCSV}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-semibold transition-all cursor-pointer"
                      >
                        <Download className="w-3 h-3" />
                        Export
                      </button>
                    </div>
                  </div>
                </div>



                {/* ── Compact Toolbar ── */}
                <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 border-b border-slate-200 dark:border-slate-800 text-xs flex-shrink-0 bg-white dark:bg-slate-950">
                  <div className="flex items-center gap-2 flex-wrap">
                    {/* Overdue alert inline pill */}
                    {overdueQty > 0 && (
                      <button
                        onClick={() => setWhFilterView(whFilterView === "overdue" ? "all" : "overdue")}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-red-700 dark:text-red-300 text-[10px] font-bold hover:bg-red-100 transition-all"
                      >
                        <AlertTriangle className="w-3 h-3" />
                        {overdueQty.toLocaleString()} overdue · {overdueSkuCount} SKUs
                        <span className="ml-0.5 underline">{whFilterView === "overdue" ? "Show all" : "Filter"}</span>
                      </button>
                    )}
                    {/* Search */}
                    <div className="relative min-w-[220px]">
                      <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-400" />
                      <input
                        type="text"
                        value={whSearchQuery}
                        onChange={(e) => setWhSearchQuery(e.target.value)}
                        placeholder="Search SKU code or title..."
                        className="w-full pl-8 pr-7 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                      />
                      {whSearchQuery && (
                        <button
                          onClick={() => setWhSearchQuery("")}
                          className="absolute right-2 top-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    {/* Filter Pills */}
                    <div className="flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                      <button
                        onClick={() => setWhFilterView("all")}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all cursor-pointer ${
                          whFilterView === "all"
                            ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs"
                            : "text-slate-500 hover:text-slate-900 dark:hover:text-white"
                        }`}
                      >
                        All ({allSkuIds.length})
                      </button>
                      <button
                        onClick={() => setWhFilterView("overdue")}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all cursor-pointer ${
                          whFilterView === "overdue"
                            ? "bg-red-500 text-white shadow-xs"
                            : "text-red-600 dark:text-red-400 hover:text-red-700"
                        }`}
                      >
                        Overdue ({overdueSkuCount})
                      </button>
                      <button
                        onClick={() => setWhFilterView("today")}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all cursor-pointer ${
                          whFilterView === "today"
                            ? "bg-amber-500 text-white shadow-xs"
                            : "text-amber-600 dark:text-amber-400 hover:text-amber-700"
                        }`}
                      >
                        Today ({todaySkuCount})
                      </button>
                      <button
                        onClick={() => setWhFilterView("upcoming")}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all cursor-pointer ${
                          whFilterView === "upcoming"
                            ? "bg-emerald-600 text-white shadow-xs"
                            : "text-emerald-600 dark:text-emerald-400 hover:text-emerald-700"
                        }`}
                      >
                        Upcoming ({upcomingSkuCount})
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 self-end sm:self-auto">
                    {/* Sort */}
                    <div className="flex items-center gap-1 text-[11px] text-slate-500">
                      <ArrowUpDown className="w-3 h-3" />
                      <span>Sort:</span>
                      <select
                        value={whSortBy}
                        onChange={(e) => setWhSortBy(e.target.value as "qty" | "sku")}
                        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 outline-none cursor-pointer"
                      >
                        <option value="qty">Highest Qty (Pareto)</option>
                        <option value="sku">SKU Code (A-Z)</option>
                      </select>
                    </div>

                    <span className="text-[11px] text-slate-400 font-medium">
                      Showing {filteredSkuIds.length} of {allSkuIds.length} SKUs
                    </span>
                  </div>
                </div>

                {/* ── Pivot Matrix Table ── */}
                <div className="flex-1 min-h-0 overflow-auto p-4 bg-slate-50/50 dark:bg-slate-900/30 [scrollbar-width:thin] [scrollbar-color:theme(colors.slate.300)_transparent] dark:[scrollbar-color:theme(colors.slate.700)_transparent]">
                  {filteredSkuIds.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-20 text-slate-400 gap-3">
                      <div className="p-4 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-sm">
                        <Package className="w-8 h-8 text-slate-400" />
                      </div>
                      <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">
                        No SKUs match the current filters
                      </p>
                      <button
                        onClick={() => {
                          setWhSearchQuery("");
                          setWhFilterView("all");
                        }}
                        className="text-xs text-indigo-600 dark:text-indigo-400 hover:underline font-medium"
                      >
                        Clear filters &amp; show all
                      </button>
                    </div>
                  ) : (
                    <div className="border border-slate-200 dark:border-slate-800 rounded-xl shadow-xs bg-white dark:bg-slate-950" style={{ minWidth: "max-content" }}>
                      <table data-matrix-table className="w-full border-collapse text-left text-xs min-w-max">
                        <thead className="sticky top-0 z-20 bg-slate-100 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 shadow-[0_1px_3px_rgba(0,0,0,0.06)]">
                          <tr>
                            {/* SKU Column Header */}
                            <th className="sticky left-0 z-30 bg-slate-100 dark:bg-slate-900 px-3 py-3 text-left font-bold text-slate-700 dark:text-slate-200 border-r border-slate-200 dark:border-slate-800 min-w-[260px]">
                              <div className="flex flex-col gap-0.5">
                                <span className="uppercase text-[10px] tracking-wider text-slate-500 dark:text-slate-400 font-bold">SKU &amp; Product Details</span>
                                <span className="text-[9px] text-slate-400 dark:text-slate-500 font-normal normal-case">Packed ✓ / Planned qty &middot; SET items highlighted</span>
                              </div>
                            </th>

                            {/* Deadline Columns */}
                            {sortedDeadlines.map((dl) => {
                              const meta = getDeadlineMeta(dl);
                              return (
                                <th
                                  key={dl}
                                  className={`px-3 py-2.5 text-center border-r border-slate-200 dark:border-slate-800 min-w-[140px] transition-colors ${
                                    meta.status === "overdue"
                                      ? "bg-red-50/70 dark:bg-red-950/30 text-red-900 dark:text-red-200"
                                      : meta.status === "today"
                                      ? "bg-amber-50/70 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200"
                                      : meta.status === "upcoming"
                                      ? "bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-slate-200"
                                      : "bg-slate-50 dark:bg-slate-900 text-slate-500"
                                  }`}
                                >
                                  <div className="flex flex-col items-center gap-0.5">
                                    <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
                                      {meta.dayName}
                                    </span>
                                    <span className="text-xs font-black tracking-tight">
                                      {meta.label}
                                    </span>
                                    {meta.status === "overdue" && (
                                      <span className="text-[9px] font-bold text-red-700 dark:text-red-400 bg-red-100 dark:bg-red-900/60 px-1.5 py-0.2 rounded-full border border-red-200 dark:border-red-800">
                                        {Math.abs(meta.daysFromNow)}d overdue
                                      </span>
                                    )}
                                    {meta.status === "today" && (
                                      <span className="text-[9px] font-black text-amber-800 dark:text-amber-300 bg-amber-100 dark:bg-amber-900/60 px-1.5 py-0.2 rounded-full border border-amber-200 dark:border-amber-800">
                                        TODAY
                                      </span>
                                    )}
                                    {meta.status === "upcoming" && meta.daysFromNow !== Infinity && (
                                      <span className="text-[9px] font-medium text-emerald-600 dark:text-emerald-400">
                                        in {meta.daysFromNow}d
                                      </span>
                                    )}
                                  </div>
                                </th>
                              );
                            })}

                            {/* Consolidated Row Total Header */}
                            <th className="px-4 py-3 text-center font-black uppercase text-[10px] tracking-wider bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 min-w-[110px]">
                              Consolidated Total
                            </th>
                          </tr>
                        </thead>

                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {filteredSkuIds.map((skuId) => {
                            const product = allSkus.find((p) => p.id === skuId);
                            const skuName = product?.sku || `SKU#${skuId}`;
                            const skuTotal = sortedDeadlines.reduce(
                              (sum, dl) => sum + (pivot[skuId]?.[dl]?.qty || 0),
                              0,
                            );
                            const comp = skuCompletion[skuId];
                            const compDone = comp?.completed || 0;
                            const compPlanned = comp?.planned || skuTotal;
                            const compPct = compPlanned > 0 ? Math.min(100, Math.round((compDone / compPlanned) * 100)) : 0;
                            const isSetSku = skuName.toLowerCase().startsWith("set-") || skuName.toLowerCase().startsWith("set ");

                            return (
                              <tr
                                key={skuId}
                                className="hover:bg-slate-50 dark:hover:bg-slate-900/40 transition-colors group"
                              >
                                {/* Sticky SKU cell */}
                                <td className="sticky left-0 z-10 bg-white dark:bg-slate-950 group-hover:bg-slate-50 dark:group-hover:bg-slate-900/40 border-r border-slate-200 dark:border-slate-800 px-3 py-2.5 transition-colors min-w-[260px]">
                                  <div className="flex items-start gap-2.5">
                                    {product?.image_url ? (
                                      <img
                                        src={product.image_url}
                                        alt={skuName}
                                        className="w-9 h-9 rounded-lg object-cover border border-slate-200 dark:border-slate-700 flex-shrink-0 shadow-sm mt-0.5"
                                      />
                                    ) : (
                                      <div className={`w-9 h-9 rounded-lg border flex items-center justify-center text-[10px] font-black flex-shrink-0 mt-0.5 ${
                                        isSetSku
                                          ? "bg-violet-50 dark:bg-violet-950/40 border-violet-200 dark:border-violet-800 text-violet-700 dark:text-violet-300"
                                          : "bg-indigo-50 dark:bg-indigo-950/40 border-indigo-100 dark:border-indigo-900 text-indigo-600 dark:text-indigo-400"
                                      }`}>
                                        {isSetSku ? "SET" : skuName.slice(0, 2).toUpperCase()}
                                      </div>
                                    )}
                                    <div className="min-w-0 flex-1">
                                      {/* SKU Code + SET badge */}
                                      <div className="flex items-center gap-1.5 flex-wrap">
                                        <p className="font-mono font-bold text-slate-900 dark:text-slate-100 text-xs tracking-tight">
                                          {skuName}
                                        </p>
                                        {isSetSku && (
                                          <span className="text-[8px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded bg-violet-100 dark:bg-violet-900/50 text-violet-700 dark:text-violet-300 border border-violet-200 dark:border-violet-800">
                                            SET
                                          </span>
                                        )}
                                        {product?.unit_of_measure && (
                                          <span className="text-[8px] font-semibold text-slate-400 bg-slate-100 dark:bg-slate-800 px-1 py-0.5 rounded">
                                            {product.unit_of_measure}
                                          </span>
                                        )}
                                      </div>
                                      {/* Product name */}
                                      <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate max-w-[190px] mt-0.5">
                                        {product?.name || "—"}
                                      </p>
                                      {/* Completion progress: 3800 / 9168 (34%) */}
                                      {compPlanned > 0 && (
                                        <div className="mt-1.5">
                                          <div className="flex items-center justify-between mb-0.5">
                                            <span className={`text-[10px] font-bold ${
                                              compPct >= 100 ? "text-emerald-600 dark:text-emerald-400" :
                                              compPct >= 60 ? "text-blue-600 dark:text-blue-400" :
                                              compPct >= 30 ? "text-amber-600 dark:text-amber-400" :
                                              "text-red-600 dark:text-red-400"
                                            }`}>
                                              {compDone.toLocaleString()}
                                              <span className="text-slate-400 dark:text-slate-600 font-normal"> / {compPlanned.toLocaleString()}</span>
                                            </span>
                                            <span className={`text-[9px] font-black px-1.5 py-0.5 rounded-full ${
                                              compPct >= 100 ? "bg-emerald-100 dark:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300" :
                                              compPct >= 60 ? "bg-blue-100 dark:bg-blue-900/50 text-blue-700 dark:text-blue-300" :
                                              compPct >= 30 ? "bg-amber-100 dark:bg-amber-900/50 text-amber-700 dark:text-amber-300" :
                                              "bg-red-100 dark:bg-red-900/50 text-red-700 dark:text-red-300"
                                            }`}>
                                              {compPct}%
                                            </span>
                                          </div>
                                          {/* Progress bar */}
                                          <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                                            <div
                                              className={`h-full rounded-full transition-all ${
                                                compPct >= 100 ? "bg-emerald-500" :
                                                compPct >= 60 ? "bg-blue-500" :
                                                compPct >= 30 ? "bg-amber-500" :
                                                "bg-red-500"
                                              }`}
                                              style={{ width: `${compPct}%` }}
                                            />
                                          </div>
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                </td>

                                {/* Deadline Qty Cells */}
                                {sortedDeadlines.map((dl) => {
                                  const cell = pivot[skuId]?.[dl];
                                  const meta = getDeadlineMeta(dl);

                                  if (!cell || cell.qty === 0) {
                                    return (
                                      <td
                                        key={dl}
                                        className="border-r border-slate-100 dark:border-slate-800 px-3 py-2.5 text-center text-slate-300 dark:text-slate-700 text-xs"
                                      >
                                        ·
                                      </td>
                                    );
                                  }

                                  const cellCompPct = cell.qty > 0 ? Math.min(100, Math.round((cell.completionQty / cell.qty) * 100)) : 0;
                                  const remaining = Math.max(0, cell.qty - cell.completionQty);

                                  return (
                                    <td
                                      key={dl}
                                      className={`border-r border-slate-100 dark:border-slate-800 px-3 py-2 text-center transition-colors ${
                                        meta.status === "overdue"
                                          ? "bg-red-50/40 dark:bg-red-950/15"
                                          : meta.status === "today"
                                          ? "bg-amber-50/40 dark:bg-amber-950/15"
                                          : ""
                                      }`}
                                    >
                                      <div className="flex flex-col items-center gap-0.5">
                                        {/* Planned qty — primary large number */}
                                        <span
                                          className={`text-sm font-black leading-tight ${
                                            meta.status === "overdue"
                                              ? "text-red-700 dark:text-red-400"
                                              : meta.status === "today"
                                              ? "text-amber-700 dark:text-amber-400"
                                              : "text-slate-800 dark:text-slate-200"
                                          }`}
                                        >
                                          {cell.qty.toLocaleString()}
                                        </span>

                                        {/* Completion display */}
                                        {cell.completionQty > 0 && (
                                          <div className="w-full mt-0.5">
                                            {/* Mini progress bar */}
                                            <div className="w-full h-1 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden mb-0.5">
                                              <div
                                                className={`h-full rounded-full ${
                                                  cellCompPct >= 100 ? "bg-emerald-500" :
                                                  cellCompPct >= 60 ? "bg-blue-500" :
                                                  cellCompPct >= 30 ? "bg-amber-500" :
                                                  "bg-red-400"
                                                }`}
                                                style={{ width: `${cellCompPct}%` }}
                                              />
                                            </div>
                                            {/* done only — target qty already shown as the large number above */}
                                            <span className={`text-[9px] font-bold ${
                                              cellCompPct >= 100 ? "text-emerald-600 dark:text-emerald-400" :
                                              cellCompPct >= 60 ? "text-blue-600 dark:text-blue-400" :
                                              "text-slate-500 dark:text-slate-400"
                                            }`}>
                                              ✓ {cell.completionQty.toLocaleString()}
                                            </span>
                                          </div>
                                        )}

                                        {/* Ticket badge */}
                                        {cell.ticketIds.length > 1 ? (
                                          <TooltipProvider>
                                            <Tooltip>
                                              <TooltipTrigger asChild>
                                                <span className="inline-flex items-center gap-0.5 text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-indigo-600 dark:text-indigo-400 border border-slate-200 dark:border-slate-700 cursor-help mt-0.5">
                                                  {cell.ticketIds.length} orders
                                                </span>
                                              </TooltipTrigger>
                                              <TooltipContent className="bg-slate-900 text-white text-xs p-2 rounded-lg shadow-xl border border-slate-700">
                                                <p className="font-bold border-b border-slate-700 pb-1 mb-1">
                                                  Combined Orders:
                                                </p>
                                                <p className="font-mono">#{cell.ticketIds.join(", #")}</p>
                                              </TooltipContent>
                                            </Tooltip>
                                          </TooltipProvider>
                                        ) : (
                                          <span className="text-[9px] text-slate-400 font-mono mt-0.5">
                                            #{cell.ticketIds[0]}
                                          </span>
                                        )}
                                      </div>
                                    </td>
                                  );
                                })}

                                {/* Row Total Cell */}
                                <td className="px-3 py-2 text-center bg-indigo-50/40 dark:bg-indigo-950/20">
                                  <span className="text-sm font-black text-indigo-700 dark:text-indigo-400">
                                    {skuTotal.toLocaleString()}
                                  </span>
                                  {compDone > 0 && (
                                    <div className="mt-0.5">
                                      <div className="w-full h-1 rounded-full bg-indigo-100 dark:bg-indigo-900/40 overflow-hidden mb-0.5">
                                        <div
                                          className={`h-full rounded-full ${
                                            compPct >= 100 ? "bg-emerald-500" :
                                            compPct >= 60 ? "bg-blue-500" :
                                            "bg-indigo-400"
                                          }`}
                                          style={{ width: `${compPct}%` }}
                                        />
                                      </div>
                                      <span className="text-[9px] font-bold text-indigo-500 dark:text-indigo-400">
                                        {compDone.toLocaleString()} done · {compPct}%
                                      </span>
                                    </div>
                                  )}
                                </td>
                              </tr>
                            );
                          })}

                          {/* ── Summary Totals Row (Demand + Completion merged) ── */}
                          {(() => {
                            const deadlineCompTotals: Record<string, number> = {};
                            for (const dl of sortedDeadlines) {
                              deadlineCompTotals[dl] = filteredSkuIds.reduce(
                                (sum, sid) => sum + (pivot[sid]?.[dl]?.completionQty || 0), 0,
                              );
                            }
                            const grandComp = Object.values(deadlineCompTotals).reduce((a, b) => a + b, 0);
                            const oPct = grandTotal > 0 ? Math.min(100, Math.round((grandComp / grandTotal) * 100)) : 0;
                            const oBadge = oPct >= 100 ? "bg-emerald-500/30 text-emerald-300" : oPct >= 60 ? "bg-blue-500/30 text-blue-300" : oPct >= 30 ? "bg-amber-500/30 text-amber-300" : "bg-red-500/30 text-red-300";
                            const oBar   = oPct >= 100 ? "bg-emerald-400" : oPct >= 60 ? "bg-blue-400" : oPct >= 30 ? "bg-amber-400" : "bg-red-400";
                            return (
                              <tr className="sticky bottom-0 z-20 bg-slate-900 text-white font-black shadow-[0_-2px_10px_rgba(0,0,0,0.4)]">
                                {/* Label cell */}
                                <td className="sticky left-0 z-30 bg-slate-900 px-4 py-3 border-r border-slate-700">
                                  <div className="flex flex-col gap-1">
                                    <div className="flex items-center justify-between">
                                      <span className="text-[11px] font-black uppercase tracking-wider text-slate-200">Total Demand</span>
                                      <span className="text-[10px] text-slate-400 font-normal">{filteredSkuIds.length} SKUs</span>
                                    </div>
                                    <div className="flex items-center justify-between">
                                      <span className="text-[10px] font-bold text-emerald-400">✓ {grandComp.toLocaleString()} packed</span>
                                      <span className={`text-[9px] font-black px-1.5 py-0.5 rounded-full ${oBadge}`}>{oPct}%</span>
                                    </div>
                                    <div className="w-full h-[3px] rounded-full bg-slate-700 overflow-hidden">
                                      <div className={`h-full rounded-full ${oBar}`} style={{ width: `${oPct}%` }} />
                                    </div>
                                  </div>
                                </td>
                                {/* Per-deadline cells */}
                                {sortedDeadlines.map((dl) => {
                                  const planned = deadlineTotals[dl] || 0;
                                  const comp    = deadlineCompTotals[dl] || 0;
                                  const pct     = planned > 0 ? Math.min(100, Math.round((comp / planned) * 100)) : 0;
                                  const meta    = getDeadlineMeta(dl);
                                  const textCl  = meta.status === "overdue" && planned > 0 ? "text-red-400" : meta.status === "today" && planned > 0 ? "text-amber-400" : "text-slate-100";
                                  const bgCl    = meta.status === "overdue" && planned > 0 ? "bg-red-950/40" : meta.status === "today" && planned > 0 ? "bg-amber-950/40" : "";
                                  const compCl  = pct >= 100 ? "text-emerald-400" : pct >= 60 ? "text-blue-400" : pct >= 30 ? "text-amber-400" : comp > 0 ? "text-red-400" : "text-slate-600";
                                  const barCl   = pct >= 100 ? "bg-emerald-400" : pct >= 60 ? "bg-blue-400" : pct >= 30 ? "bg-amber-400" : "bg-red-400";
                                  return (
                                    <td key={dl} className={`px-3 py-2.5 text-center border-r border-slate-800 ${bgCl}`}>
                                      <div className="flex flex-col items-center gap-0.5">
                                        <span className={`text-sm font-black ${textCl}`}>{planned > 0 ? planned.toLocaleString() : "—"}</span>
                                        {planned > 0 && (
                                          <>
                                            <div className="w-full h-[3px] rounded-full bg-slate-700 overflow-hidden">
                                              <div className={`h-full rounded-full ${barCl}`} style={{ width: `${pct}%` }} />
                                            </div>
                                            <span className={`text-[9px] font-bold ${compCl}`}>{comp > 0 ? `✓ ${comp.toLocaleString()} · ${pct}%` : "—"}</span>
                                          </>
                                        )}
                                      </div>
                                    </td>
                                  );
                                })}
                                {/* Grand total column */}
                                <td className="px-4 py-3 text-center bg-indigo-700">
                                  <div className="flex flex-col items-center gap-0.5">
                                    <span className="text-base font-black text-white">{grandTotal.toLocaleString()}</span>
                                    <div className="w-full h-[3px] rounded-full bg-indigo-500/40 overflow-hidden">
                                      <div className={`h-full rounded-full ${oBar}`} style={{ width: `${oPct}%` }} />
                                    </div>
                                    <span className={`text-[9px] font-bold ${oPct >= 100 ? "text-emerald-400" : oPct >= 60 ? "text-blue-300" : oPct >= 30 ? "text-amber-300" : "text-red-300"}`}>✓ {grandComp.toLocaleString()} · {oPct}%</span>
                                  </div>
                                </td>
                              </tr>
                            );
                          })()}

                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* ── Executive Modal Footer ── */}
                <div data-matrix-footer className="flex flex-col sm:flex-row items-center justify-between gap-3 px-6 py-3 bg-slate-50 dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 flex-shrink-0">
                  <div className="flex items-center gap-2 text-[11px]">
                    <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                    <span>
                      Live intelligence from {whTickets.length} active tickets · Priority Rule: Revised Deadline takes precedence over Original Deadline.
                    </span>
                  </div>

                  <div className="flex items-center gap-3">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={handleExportCSV}
                      className="text-xs font-semibold gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Export Spreadsheet
                    </Button>
                    <Button
                      variant="default"
                      size="sm"
                      onClick={() => setWhDashOpen(false)}
                      className="bg-slate-900 hover:bg-slate-800 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-100 text-xs font-bold px-4"
                    >
                      Close Matrix
                    </Button>
                  </div>
                </div>
              </div>
            );
          })()}
        </DialogContent>
        )}
      </Dialog>

      {/* ═══════════════════════════════════════════════════════════════════════
           ✅ BULK CHANNEL SKU PLANNING MATRIX (Blinkit / Amazon / Swiggy etc.)
           Same structure as the Warehouse Planning Matrix but for Bulk tickets.
           Pivot: SKU × Deadline, grouped by channel, with project name info.
           ═══════════════════════════════════════════════════════════════════════ */}
      <Dialog open={bulkMatrixOpen} onOpenChange={setBulkMatrixOpen}>
        {bulkMatrixOpen && (
          <DialogContent className="bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl w-[98vw] max-w-[1450px] max-h-[92vh] flex flex-col p-0 overflow-hidden [&>button]:text-slate-400 [&>button:hover]:text-white [&>button]:top-4 [&>button]:right-5 [&>button]:h-8 [&>button]:w-8 [&>button]:flex [&>button]:items-center [&>button]:justify-center [&>button]:rounded-lg [&>button]:bg-white/10 [&>button:hover]:bg-white/20 [&>button]:border [&>button]:border-white/10 [&>button]:transition-all">
          {(() => {
            // ── 1. Collect Bulk open tickets ───────────────────────────────
            const bulkTickets = statusTickets.filter(
              (t) =>
                (t.ticket_type === "Bulk" || t.ticket_type === "Bulk-packing") &&
                ["Accepted", "Raised"].includes(t.status),
            );

            // ── 1b. Discover unique channels ──────────────────────────────
            const channelSet = new Set<string>();
            for (const t of bulkTickets) {
              channelSet.add(t.channel || "Uncategorized");
            }
            const availableChannels = [...channelSet].sort();

            // ── 1c. Filter by selected channel ───────────────────────────
            const channelFiltered =
              bulkMatrixChannel === "all"
                ? bulkTickets
                : bulkTickets.filter(
                    (t) => (t.channel || "Uncategorized") === bulkMatrixChannel,
                  );

            // ── 2. Build pivot: skuId → deadline → { qty, completionQty, ticketIds, projectNames } ─
            const pivot: Record<
              number,
              Record<
                string,
                { qty: number; completionQty: number; ticketIds: number[]; projectNames: string[] }
              >
            > = {};
            const deadlineSet = new Set<string>();
            const skuCompletion: Record<number, { planned: number; completed: number }> = {};

            for (const ticket of channelFiltered) {
              const effDeadline = ticket.revised_deadline
                ? toISODate(ticket.revised_deadline)
                : ticket.deadline_date
                ? toISODate(ticket.deadline_date)
                : "No Deadline";

              deadlineSet.add(effDeadline);

              for (const sku of ticket.skus) {
                if (!pivot[sku.sku_id]) pivot[sku.sku_id] = {};
                if (!pivot[sku.sku_id][effDeadline]) {
                  pivot[sku.sku_id][effDeadline] = { qty: 0, completionQty: 0, ticketIds: [], projectNames: [] };
                }
                pivot[sku.sku_id][effDeadline].qty += sku.qty || 0;
                pivot[sku.sku_id][effDeadline].completionQty += sku.completion_qty || 0;
                if (!pivot[sku.sku_id][effDeadline].ticketIds.includes(ticket.project_id)) {
                  pivot[sku.sku_id][effDeadline].ticketIds.push(ticket.project_id);
                  pivot[sku.sku_id][effDeadline].projectNames.push(
                    ticket.project_name || `#${ticket.project_id}`,
                  );
                }
                if (!skuCompletion[sku.sku_id]) skuCompletion[sku.sku_id] = { planned: 0, completed: 0 };
                skuCompletion[sku.sku_id].planned += sku.qty || 0;
                skuCompletion[sku.sku_id].completed += sku.completion_qty || 0;
              }
            }

            // ── 3. Sort deadline columns chronologically ──────────────────
            const sortedDeadlines = [...deadlineSet].sort((a, b) => {
              if (a === "No Deadline") return 1;
              if (b === "No Deadline") return -1;
              return new Date(a).getTime() - new Date(b).getTime();
            });

            const allSkuIds = Object.keys(pivot).map(Number);

            // ── 4. Deadline column metadata ───────────────────────────────
            const today = new Date();
            today.setHours(0, 0, 0, 0);

            const getBulkDeadlineMeta = (dl: string) => {
              if (dl === "No Deadline")
                return { label: "No Deadline", dayName: "Unset", status: "none" as const, daysFromNow: Infinity };
              const d = new Date(dl);
              d.setHours(0, 0, 0, 0);
              const diff = Math.round((d.getTime() - today.getTime()) / 86400000);
              const status =
                diff < 0
                  ? ("overdue" as const)
                  : diff === 0
                  ? ("today" as const)
                  : ("upcoming" as const);
              const label = d.toLocaleDateString("en-IN", { day: "2-digit", month: "short" });
              const dayName = d.toLocaleDateString("en-IN", { weekday: "short" });
              return { label, dayName, status, daysFromNow: diff };
            };

            // Totals
            const deadlineTotals: Record<string, number> = {};
            for (const dl of sortedDeadlines) {
              deadlineTotals[dl] = allSkuIds.reduce((sum, sid) => sum + (pivot[sid]?.[dl]?.qty || 0), 0);
            }
            const grandTotal = Object.values(deadlineTotals).reduce((a, b) => a + b, 0);

            const overdueQty = sortedDeadlines
              .filter((dl) => getBulkDeadlineMeta(dl).status === "overdue")
              .reduce((sum, dl) => sum + deadlineTotals[dl], 0);
            const todayQty = sortedDeadlines
              .filter((dl) => getBulkDeadlineMeta(dl).status === "today")
              .reduce((sum, dl) => sum + deadlineTotals[dl], 0);
            const upcomingQty = sortedDeadlines
              .filter((dl) => getBulkDeadlineMeta(dl).status === "upcoming")
              .reduce((sum, dl) => sum + deadlineTotals[dl], 0);

            const overdueSkuCount = allSkuIds.filter((sid) =>
              sortedDeadlines.some(
                (dl) => getBulkDeadlineMeta(dl).status === "overdue" && (pivot[sid]?.[dl]?.qty || 0) > 0,
              ),
            ).length;
            const todaySkuCount = allSkuIds.filter((sid) =>
              sortedDeadlines.some(
                (dl) => getBulkDeadlineMeta(dl).status === "today" && (pivot[sid]?.[dl]?.qty || 0) > 0,
              ),
            ).length;
            const upcomingSkuCount = allSkuIds.filter((sid) =>
              sortedDeadlines.some(
                (dl) => getBulkDeadlineMeta(dl).status === "upcoming" && (pivot[sid]?.[dl]?.qty || 0) > 0,
              ),
            ).length;

            // ── 5. Search & Filter & Sort ─────────────────────────────────
            let filteredSkuIds = allSkuIds.filter((sid) => {
              const product = allSkus.find((p) => p.id === sid);
              const skuCode = (product?.sku || `SKU#${sid}`).toLowerCase();
              const prodName = (product?.product_name || product?.category_name || "").toLowerCase();
              const q = bulkMatrixSearch.trim().toLowerCase();
              if (q && !skuCode.includes(q) && !prodName.includes(q)) return false;

              if (bulkMatrixFilterView === "overdue") {
                return sortedDeadlines.some(
                  (dl) => getBulkDeadlineMeta(dl).status === "overdue" && (pivot[sid]?.[dl]?.qty || 0) > 0,
                );
              }
              if (bulkMatrixFilterView === "today") {
                return sortedDeadlines.some(
                  (dl) => getBulkDeadlineMeta(dl).status === "today" && (pivot[sid]?.[dl]?.qty || 0) > 0,
                );
              }
              if (bulkMatrixFilterView === "upcoming") {
                return sortedDeadlines.some(
                  (dl) => getBulkDeadlineMeta(dl).status === "upcoming" && (pivot[sid]?.[dl]?.qty || 0) > 0,
                );
              }
              return true;
            });

            // Sort
            filteredSkuIds.sort((a, b) => {
              if (bulkMatrixSortBy === "qty") {
                const totalA = sortedDeadlines.reduce((s, dl) => s + (pivot[a]?.[dl]?.qty || 0), 0);
                const totalB = sortedDeadlines.reduce((s, dl) => s + (pivot[b]?.[dl]?.qty || 0), 0);
                return totalB - totalA;
              } else {
                const skuA = allSkus.find((p) => p.id === a)?.sku || `SKU#${a}`;
                const skuB = allSkus.find((p) => p.id === b)?.sku || `SKU#${b}`;
                return skuA.localeCompare(skuB);
              }
            });

            // CSV Export
            const handleBulkExportCSV = () => {
              try {
                const headers = [
                  "SKU Code",
                  "Product Name",
                  "UOM",
                  ...sortedDeadlines.map((dl) => {
                    if (dl === "No Deadline") return "No Deadline";
                    const d = new Date(dl);
                    return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
                  }),
                  "Total Planned Qty",
                ];

                const rows = filteredSkuIds.map((sid) => {
                  const p = allSkus.find((x) => x.id === sid);
                  const skuCode = `"${(p?.sku || `SKU#${sid}`).replace(/"/g, '""')}"`;
                  const name = `"${(p?.product_name || p?.category_name || "N/A").replace(/"/g, '""')}"`;
                  const uom = `"${(p?.unit_of_measure || "PCS").replace(/"/g, '""')}"`;
                  const cells = sortedDeadlines.map((dl) => pivot[sid]?.[dl]?.qty || 0);
                  const rowTotal = sortedDeadlines.reduce((s, dl) => s + (pivot[sid]?.[dl]?.qty || 0), 0);
                  return [skuCode, name, uom, ...cells, rowTotal].join(",");
                });

                const totalRow = [
                  '"TOTAL CONSOLIDATED"',
                  '""',
                  '""',
                  ...sortedDeadlines.map((dl) => deadlineTotals[dl] || 0),
                  grandTotal,
                ].join(",");

                const csvContent =
                  "data:text/csv;charset=utf-8,\uFEFF" +
                  [headers.join(","), ...rows, totalRow].join("\r\n");
                const encodedUri = encodeURI(csvContent);
                const link = document.createElement("a");
                link.setAttribute("href", encodedUri);
                link.setAttribute(
                  "download",
                  `Bulk_Channel_Planning_Matrix_${bulkMatrixChannel === "all" ? "All" : bulkMatrixChannel}_${new Date().toISOString().slice(0, 10)}.csv`,
                );
                document.body.appendChild(link);
                link.click();
                document.body.removeChild(link);
                toast.success("Bulk channel matrix exported successfully");
              } catch (e) {
                toast.error("Failed to export matrix");
              }
            };

            const channelLabel =
              bulkMatrixChannel === "all" ? "All Channels" : bulkMatrixChannel;

            return (
              <div ref={bulkMatrixContainerRef} className="flex flex-col overflow-hidden" style={{ height: "min(92vh, 100%)" }}>
                {/* ── Header ── */}
                <div className="bg-slate-950 text-white px-5 py-3 relative border-b border-slate-800 flex-shrink-0">
                  <div className="absolute top-0 left-0 right-0 h-0.5 bg-gradient-to-r from-orange-500 via-red-500 to-pink-400" />
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-lg bg-orange-500/20 border border-orange-400/30 flex items-center justify-center flex-shrink-0">
                        <BarChart3 className="w-4 h-4 text-orange-400" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <DialogTitle className="text-sm font-bold tracking-tight text-white">
                            Bulk Channel SKU Planning Matrix
                          </DialogTitle>
                          <span className="text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded-full bg-orange-500/20 text-orange-300 border border-orange-500/30">
                            Executive
                          </span>
                        </div>
                        <p className="text-[10px] text-slate-400">
                          Effective Deadline · {channelLabel} · Dispatch Schedule
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 mr-8">
                      {/* KPI strip */}
                      <div className="hidden md:flex items-center gap-3 px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-[11px]">
                        <span className="text-slate-400">Total:</span>
                        <span className="font-black text-white">{grandTotal.toLocaleString()}</span>
                        <span className="w-px h-3 bg-slate-700" />
                        {overdueQty > 0 && (
                          <>
                            <span className="font-black text-red-400">{overdueQty.toLocaleString()}</span>
                            <span className="text-red-400/70">overdue</span>
                            <span className="w-px h-3 bg-slate-700" />
                          </>
                        )}
                        {todayQty > 0 && (
                          <>
                            <span className="font-black text-amber-400">{todayQty.toLocaleString()}</span>
                            <span className="text-amber-400/70">today</span>
                            <span className="w-px h-3 bg-slate-700" />
                          </>
                        )}
                        <span className="font-black text-emerald-400">{upcomingQty.toLocaleString()}</span>
                        <span className="text-emerald-400/70">upcoming</span>
                        <span className="w-px h-3 bg-slate-700" />
                        <span className="text-slate-400">
                          {allSkuIds.length} SKUs · {channelFiltered.length} tickets
                        </span>
                      </div>

                      <button
                        onClick={handleBulkExportCSV}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-500 text-white text-[11px] font-semibold transition-all cursor-pointer"
                      >
                        <Download className="w-3 h-3" />
                        Export
                      </button>
                    </div>
                  </div>
                </div>

                {/* ── Toolbar ── */}
                <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 border-b border-slate-200 dark:border-slate-800 text-xs flex-shrink-0 bg-white dark:bg-slate-950">
                  <div className="flex items-center gap-2 flex-wrap">
                    {/* Channel selector */}
                    <div className="flex items-center gap-1.5 text-[11px]">
                      <Building2 className="w-3.5 h-3.5 text-orange-500" />
                      <select
                        value={bulkMatrixChannel}
                        onChange={(e) => setBulkMatrixChannel(e.target.value)}
                        className="bg-white dark:bg-slate-900 border border-orange-200 dark:border-orange-800 rounded-lg px-2.5 py-1.5 text-[11px] font-bold text-slate-800 dark:text-slate-200 outline-none cursor-pointer focus:ring-1 focus:ring-orange-500"
                      >
                        <option value="all">All Channels ({bulkTickets.length})</option>
                        {availableChannels.map((ch) => (
                          <option key={ch} value={ch}>
                            {ch} ({bulkTickets.filter((t) => (t.channel || "Uncategorized") === ch).length})
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Overdue alert */}
                    {overdueQty > 0 && (
                      <button
                        onClick={() =>
                          setBulkMatrixFilterView(bulkMatrixFilterView === "overdue" ? "all" : "overdue")
                        }
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-red-700 dark:text-red-300 text-[10px] font-bold hover:bg-red-100 transition-all"
                      >
                        <AlertTriangle className="w-3 h-3" />
                        {overdueQty.toLocaleString()} overdue · {overdueSkuCount} SKUs
                        <span className="ml-0.5 underline">
                          {bulkMatrixFilterView === "overdue" ? "Show all" : "Filter"}
                        </span>
                      </button>
                    )}

                    {/* Search */}
                    <div className="relative min-w-[220px]">
                      <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-400" />
                      <input
                        type="text"
                        value={bulkMatrixSearch}
                        onChange={(e) => setBulkMatrixSearch(e.target.value)}
                        placeholder="Search SKU code or title..."
                        className="w-full pl-8 pr-7 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-orange-500"
                      />
                      {bulkMatrixSearch && (
                        <button
                          onClick={() => setBulkMatrixSearch("")}
                          className="absolute right-2 top-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    {/* Filter Pills */}
                    <div className="flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                      <button
                        onClick={() => setBulkMatrixFilterView("all")}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all cursor-pointer ${
                          bulkMatrixFilterView === "all"
                            ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs"
                            : "text-slate-500 hover:text-slate-900 dark:hover:text-white"
                        }`}
                      >
                        All ({allSkuIds.length})
                      </button>
                      <button
                        onClick={() => setBulkMatrixFilterView("overdue")}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all cursor-pointer ${
                          bulkMatrixFilterView === "overdue"
                            ? "bg-red-500 text-white shadow-xs"
                            : "text-red-600 dark:text-red-400 hover:text-red-700"
                        }`}
                      >
                        Overdue ({overdueSkuCount})
                      </button>
                      <button
                        onClick={() => setBulkMatrixFilterView("today")}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all cursor-pointer ${
                          bulkMatrixFilterView === "today"
                            ? "bg-amber-500 text-white shadow-xs"
                            : "text-amber-600 dark:text-amber-400 hover:text-amber-700"
                        }`}
                      >
                        Today ({todaySkuCount})
                      </button>
                      <button
                        onClick={() => setBulkMatrixFilterView("upcoming")}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all cursor-pointer ${
                          bulkMatrixFilterView === "upcoming"
                            ? "bg-emerald-600 text-white shadow-xs"
                            : "text-emerald-600 dark:text-emerald-400 hover:text-emerald-700"
                        }`}
                      >
                        Upcoming ({upcomingSkuCount})
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 self-end sm:self-auto">
                    <div className="flex items-center gap-1 text-[11px] text-slate-500">
                      <ArrowUpDown className="w-3 h-3" />
                      <span>Sort:</span>
                      <select
                        value={bulkMatrixSortBy}
                        onChange={(e) => setBulkMatrixSortBy(e.target.value as "qty" | "sku")}
                        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 outline-none cursor-pointer"
                      >
                        <option value="qty">Highest Qty (Pareto)</option>
                        <option value="sku">SKU Code (A-Z)</option>
                      </select>
                    </div>

                    <span className="text-[11px] text-slate-400 font-medium">
                      Showing {filteredSkuIds.length} of {allSkuIds.length} SKUs
                    </span>
                  </div>
                </div>

                {/* ── Pivot Matrix Table ── */}
                <div className="flex-1 min-h-0 overflow-auto p-4 bg-slate-50/50 dark:bg-slate-900/30 [scrollbar-width:thin] [scrollbar-color:theme(colors.slate.300)_transparent] dark:[scrollbar-color:theme(colors.slate.700)_transparent]">
                  {filteredSkuIds.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-20 text-slate-400 gap-3">
                      <div className="p-4 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-sm">
                        <Package className="w-8 h-8 text-slate-400" />
                      </div>
                      <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">
                        No SKUs match the current filters
                      </p>
                      <button
                        onClick={() => {
                          setBulkMatrixSearch("");
                          setBulkMatrixFilterView("all");
                          setBulkMatrixChannel("all");
                        }}
                        className="text-xs text-orange-600 dark:text-orange-400 hover:underline font-medium"
                      >
                        Clear filters &amp; show all
                      </button>
                    </div>
                  ) : (
                    <div
                      className="border border-slate-200 dark:border-slate-800 rounded-xl shadow-xs bg-white dark:bg-slate-950"
                      style={{ minWidth: "max-content" }}
                    >
                      <table className="w-full border-collapse text-left text-xs min-w-max">
                        <thead className="sticky top-0 z-20 bg-slate-100 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 shadow-[0_1px_3px_rgba(0,0,0,0.06)]">
                          <tr>
                            {/* SKU Column Header */}
                            <th className="sticky left-0 z-30 bg-slate-100 dark:bg-slate-900 px-3 py-3 text-left font-bold text-slate-700 dark:text-slate-200 border-r border-slate-200 dark:border-slate-800 min-w-[260px]">
                              <div className="flex flex-col gap-0.5">
                                <span className="uppercase text-[10px] tracking-wider text-slate-500 dark:text-slate-400 font-bold">
                                  SKU &amp; Product Details
                                </span>
                                <span className="text-[9px] text-slate-400 dark:text-slate-500 font-normal normal-case">
                                  Packed ✓ / Planned qty &middot; Project &amp; ticket info shown
                                </span>
                              </div>
                            </th>

                            {/* Deadline Columns */}
                            {sortedDeadlines.map((dl) => {
                              const meta = getBulkDeadlineMeta(dl);
                              return (
                                <th
                                  key={dl}
                                  className={`px-3 py-2.5 text-center border-r border-slate-200 dark:border-slate-800 min-w-[160px] transition-colors ${
                                    meta.status === "overdue"
                                      ? "bg-red-50/70 dark:bg-red-950/30 text-red-900 dark:text-red-200"
                                      : meta.status === "today"
                                      ? "bg-amber-50/70 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200"
                                      : meta.status === "upcoming"
                                      ? "bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-slate-200"
                                      : "bg-slate-50 dark:bg-slate-900 text-slate-500"
                                  }`}
                                >
                                  <div className="flex flex-col items-center gap-0.5">
                                    <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
                                      {meta.dayName}
                                    </span>
                                    <span className="text-xs font-black tracking-tight">{meta.label}</span>
                                    {meta.status === "overdue" && (
                                      <span className="text-[9px] font-bold text-red-700 dark:text-red-400 bg-red-100 dark:bg-red-900/60 px-1.5 py-0.2 rounded-full border border-red-200 dark:border-red-800">
                                        {Math.abs(meta.daysFromNow)}d overdue
                                      </span>
                                    )}
                                    {meta.status === "today" && (
                                      <span className="text-[9px] font-black text-amber-800 dark:text-amber-300 bg-amber-100 dark:bg-amber-900/60 px-1.5 py-0.2 rounded-full border border-amber-200 dark:border-amber-800">
                                        TODAY
                                      </span>
                                    )}
                                    {meta.status === "upcoming" && meta.daysFromNow !== Infinity && (
                                      <span className="text-[9px] font-medium text-emerald-600 dark:text-emerald-400">
                                        in {meta.daysFromNow}d
                                      </span>
                                    )}
                                  </div>
                                </th>
                              );
                            })}

                            {/* Consolidated Total Header */}
                            <th className="px-4 py-3 text-center font-black uppercase text-[10px] tracking-wider bg-orange-50 dark:bg-orange-950/50 text-orange-700 dark:text-orange-300 min-w-[110px]">
                              Consolidated Total
                            </th>
                          </tr>
                        </thead>

                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {filteredSkuIds.map((skuId) => {
                            const product = allSkus.find((p) => p.id === skuId);
                            const skuName = product?.sku || `SKU#${skuId}`;
                            const skuTotal = sortedDeadlines.reduce(
                              (sum, dl) => sum + (pivot[skuId]?.[dl]?.qty || 0),
                              0,
                            );
                            const comp = skuCompletion[skuId];
                            const compDone = comp?.completed || 0;
                            const compPlanned = comp?.planned || skuTotal;
                            const compPct =
                              compPlanned > 0
                                ? Math.min(100, Math.round((compDone / compPlanned) * 100))
                                : 0;
                            const isSetSku =
                              skuName.toLowerCase().startsWith("set-") ||
                              skuName.toLowerCase().startsWith("set ");

                            return (
                              <tr
                                key={skuId}
                                className="hover:bg-slate-50 dark:hover:bg-slate-900/40 transition-colors group"
                              >
                                {/* Sticky SKU cell */}
                                <td className="sticky left-0 z-10 bg-white dark:bg-slate-950 group-hover:bg-slate-50 dark:group-hover:bg-slate-900/40 border-r border-slate-200 dark:border-slate-800 px-3 py-2.5 transition-colors min-w-[260px]">
                                  <div className="flex items-start gap-2.5">
                                    {product?.image_url ? (
                                      <img
                                        src={product.image_url}
                                        alt={skuName}
                                        className="w-9 h-9 rounded-lg object-cover border border-slate-200 dark:border-slate-700 flex-shrink-0 shadow-sm mt-0.5"
                                      />
                                    ) : (
                                      <div
                                        className={`w-9 h-9 rounded-lg border flex items-center justify-center text-[10px] font-black flex-shrink-0 mt-0.5 ${
                                          isSetSku
                                            ? "bg-violet-50 dark:bg-violet-950/40 border-violet-200 dark:border-violet-800 text-violet-700 dark:text-violet-300"
                                            : "bg-orange-50 dark:bg-orange-950/40 border-orange-100 dark:border-orange-900 text-orange-600 dark:text-orange-400"
                                        }`}
                                      >
                                        {isSetSku ? "SET" : skuName.slice(0, 2).toUpperCase()}
                                      </div>
                                    )}
                                    <div className="min-w-0 flex-1">
                                      <div className="flex items-center gap-1.5 flex-wrap">
                                        <p className="font-mono font-bold text-slate-900 dark:text-slate-100 text-xs tracking-tight">
                                          {skuName}
                                        </p>
                                        {isSetSku && (
                                          <span className="text-[8px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded bg-violet-100 dark:bg-violet-900/50 text-violet-700 dark:text-violet-300 border border-violet-200 dark:border-violet-800">
                                            SET
                                          </span>
                                        )}
                                        {product?.unit_of_measure && (
                                          <span className="text-[8px] font-semibold text-slate-400 bg-slate-100 dark:bg-slate-800 px-1 py-0.5 rounded">
                                            {product.unit_of_measure}
                                          </span>
                                        )}
                                      </div>
                                      <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate max-w-[190px] mt-0.5">
                                        {product?.name || "—"}
                                      </p>
                                      {/* Completion progress */}
                                      {compPlanned > 0 && (
                                        <div className="mt-1.5">
                                          <div className="flex items-center justify-between mb-0.5">
                                            <span
                                              className={`text-[10px] font-bold ${
                                                compPct >= 100
                                                  ? "text-emerald-600 dark:text-emerald-400"
                                                  : compPct >= 60
                                                  ? "text-blue-600 dark:text-blue-400"
                                                  : compPct >= 30
                                                  ? "text-amber-600 dark:text-amber-400"
                                                  : "text-red-600 dark:text-red-400"
                                              }`}
                                            >
                                              {compDone.toLocaleString()}
                                              <span className="text-slate-400 dark:text-slate-600 font-normal">
                                                {" "}
                                                / {compPlanned.toLocaleString()}
                                              </span>
                                            </span>
                                            <span
                                              className={`text-[9px] font-black px-1.5 py-0.5 rounded-full ${
                                                compPct >= 100
                                                  ? "bg-emerald-100 dark:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300"
                                                  : compPct >= 60
                                                  ? "bg-blue-100 dark:bg-blue-900/50 text-blue-700 dark:text-blue-300"
                                                  : compPct >= 30
                                                  ? "bg-amber-100 dark:bg-amber-900/50 text-amber-700 dark:text-amber-300"
                                                  : "bg-red-100 dark:bg-red-900/50 text-red-700 dark:text-red-300"
                                              }`}
                                            >
                                              {compPct}%
                                            </span>
                                          </div>
                                          <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                                            <div
                                              className={`h-full rounded-full transition-all ${
                                                compPct >= 100
                                                  ? "bg-emerald-500"
                                                  : compPct >= 60
                                                  ? "bg-blue-500"
                                                  : compPct >= 30
                                                  ? "bg-amber-500"
                                                  : "bg-red-500"
                                              }`}
                                              style={{ width: `${compPct}%` }}
                                            />
                                          </div>
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                </td>

                                {/* Deadline Qty Cells */}
                                {sortedDeadlines.map((dl) => {
                                  const cell = pivot[skuId]?.[dl];
                                  const meta = getBulkDeadlineMeta(dl);

                                  if (!cell || cell.qty === 0) {
                                    return (
                                      <td
                                        key={dl}
                                        className="border-r border-slate-100 dark:border-slate-800 px-3 py-2.5 text-center text-slate-300 dark:text-slate-700 text-xs"
                                      >
                                        ·
                                      </td>
                                    );
                                  }

                                  const cellCompPct =
                                    cell.qty > 0
                                      ? Math.min(100, Math.round((cell.completionQty / cell.qty) * 100))
                                      : 0;

                                  return (
                                    <td
                                      key={dl}
                                      className={`border-r border-slate-100 dark:border-slate-800 px-3 py-2 text-center transition-colors ${
                                        meta.status === "overdue"
                                          ? "bg-red-50/40 dark:bg-red-950/15"
                                          : meta.status === "today"
                                          ? "bg-amber-50/40 dark:bg-amber-950/15"
                                          : ""
                                      }`}
                                    >
                                      <div className="flex flex-col items-center gap-0.5">
                                        {/* Planned qty */}
                                        <span
                                          className={`text-sm font-black leading-tight ${
                                            meta.status === "overdue"
                                              ? "text-red-700 dark:text-red-400"
                                              : meta.status === "today"
                                              ? "text-amber-700 dark:text-amber-400"
                                              : "text-slate-800 dark:text-slate-200"
                                          }`}
                                        >
                                          {cell.qty.toLocaleString()}
                                        </span>

                                        {/* Completion */}
                                        {cell.completionQty > 0 && (
                                          <div className="w-full mt-0.5">
                                            <div className="w-full h-1 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden mb-0.5">
                                              <div
                                                className={`h-full rounded-full ${
                                                  cellCompPct >= 100
                                                    ? "bg-emerald-500"
                                                    : cellCompPct >= 60
                                                    ? "bg-blue-500"
                                                    : cellCompPct >= 30
                                                    ? "bg-amber-500"
                                                    : "bg-red-400"
                                                }`}
                                                style={{ width: `${cellCompPct}%` }}
                                              />
                                            </div>
                                            <span
                                              className={`text-[9px] font-bold ${
                                                cellCompPct >= 100
                                                  ? "text-emerald-600 dark:text-emerald-400"
                                                  : cellCompPct >= 60
                                                  ? "text-blue-600 dark:text-blue-400"
                                                  : "text-slate-500 dark:text-slate-400"
                                              }`}
                                            >
                                              ✓ {cell.completionQty.toLocaleString()}
                                            </span>
                                          </div>
                                        )}

                                        {/* Project name + ticket badge */}
                                        {cell.ticketIds.length > 1 ? (
                                          <TooltipProvider>
                                            <Tooltip>
                                              <TooltipTrigger asChild>
                                                <span className="inline-flex items-center gap-0.5 text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-orange-600 dark:text-orange-400 border border-slate-200 dark:border-slate-700 cursor-help mt-0.5">
                                                  {cell.ticketIds.length} orders
                                                </span>
                                              </TooltipTrigger>
                                              <TooltipContent className="bg-slate-900 text-white text-xs p-2.5 rounded-lg shadow-xl border border-slate-700 max-w-[280px]">
                                                <p className="font-bold border-b border-slate-700 pb-1 mb-1.5">
                                                  Projects:
                                                </p>
                                                {cell.projectNames.map((pn, idx) => (
                                                  <p key={idx} className="text-[10px] py-0.5">
                                                    <span className="font-mono text-orange-300">#{cell.ticketIds[idx]}</span>{" "}
                                                    <span className="text-slate-300">{pn}</span>
                                                  </p>
                                                ))}
                                              </TooltipContent>
                                            </Tooltip>
                                          </TooltipProvider>
                                        ) : (
                                          <div className="flex flex-col items-center mt-0.5">
                                            <span className="text-[9px] text-slate-400 font-mono">
                                              #{cell.ticketIds[0]}
                                            </span>
                                            <span className="text-[8px] text-slate-400/80 truncate max-w-[130px]">
                                              {cell.projectNames[0]}
                                            </span>
                                          </div>
                                        )}
                                      </div>
                                    </td>
                                  );
                                })}

                                {/* Row Total Cell */}
                                <td className="px-3 py-2 text-center bg-orange-50/40 dark:bg-orange-950/20">
                                  <span className="text-sm font-black text-orange-700 dark:text-orange-400">
                                    {skuTotal.toLocaleString()}
                                  </span>
                                  {compDone > 0 && (
                                    <div className="mt-0.5">
                                      <div className="w-full h-1 rounded-full bg-orange-100 dark:bg-orange-900/40 overflow-hidden mb-0.5">
                                        <div
                                          className={`h-full rounded-full ${
                                            compPct >= 100
                                              ? "bg-emerald-500"
                                              : compPct >= 60
                                              ? "bg-blue-500"
                                              : "bg-orange-400"
                                          }`}
                                          style={{ width: `${compPct}%` }}
                                        />
                                      </div>
                                      <span className="text-[9px] font-bold text-orange-500 dark:text-orange-400">
                                        {compDone.toLocaleString()} done · {compPct}%
                                      </span>
                                    </div>
                                  )}
                                </td>
                              </tr>
                            );
                          })}

                          {/* ── Summary Totals Row ── */}
                          {(() => {
                            const deadlineCompTotals: Record<string, number> = {};
                            for (const dl of sortedDeadlines) {
                              deadlineCompTotals[dl] = filteredSkuIds.reduce(
                                (sum, sid) => sum + (pivot[sid]?.[dl]?.completionQty || 0),
                                0,
                              );
                            }
                            const grandComp = Object.values(deadlineCompTotals).reduce(
                              (a, b) => a + b,
                              0,
                            );
                            const oPct =
                              grandTotal > 0
                                ? Math.min(100, Math.round((grandComp / grandTotal) * 100))
                                : 0;
                            const oBadge =
                              oPct >= 100
                                ? "bg-emerald-500/30 text-emerald-300"
                                : oPct >= 60
                                ? "bg-blue-500/30 text-blue-300"
                                : oPct >= 30
                                ? "bg-amber-500/30 text-amber-300"
                                : "bg-red-500/30 text-red-300";
                            const oBar =
                              oPct >= 100
                                ? "bg-emerald-400"
                                : oPct >= 60
                                ? "bg-blue-400"
                                : oPct >= 30
                                ? "bg-amber-400"
                                : "bg-red-400";
                            return (
                              <tr className="sticky bottom-0 z-20 bg-slate-900 text-white font-black shadow-[0_-2px_10px_rgba(0,0,0,0.4)]">
                                {/* Label cell */}
                                <td className="sticky left-0 z-30 bg-slate-900 px-4 py-3 border-r border-slate-700">
                                  <div className="flex flex-col gap-1">
                                    <div className="flex items-center justify-between">
                                      <span className="text-[11px] font-black uppercase tracking-wider text-slate-200">
                                        Total Demand
                                      </span>
                                      <span className="text-[10px] text-slate-400 font-normal">
                                        {filteredSkuIds.length} SKUs
                                      </span>
                                    </div>
                                    <div className="flex items-center justify-between">
                                      <span className="text-[10px] font-bold text-emerald-400">
                                        ✓ {grandComp.toLocaleString()} packed
                                      </span>
                                      <span
                                        className={`text-[9px] font-black px-1.5 py-0.5 rounded-full ${oBadge}`}
                                      >
                                        {oPct}%
                                      </span>
                                    </div>
                                    <div className="w-full h-[3px] rounded-full bg-slate-700 overflow-hidden">
                                      <div
                                        className={`h-full rounded-full ${oBar}`}
                                        style={{ width: `${oPct}%` }}
                                      />
                                    </div>
                                  </div>
                                </td>
                                {/* Per-deadline cells */}
                                {sortedDeadlines.map((dl) => {
                                  const planned = deadlineTotals[dl] || 0;
                                  const comp = deadlineCompTotals[dl] || 0;
                                  const pct =
                                    planned > 0
                                      ? Math.min(100, Math.round((comp / planned) * 100))
                                      : 0;
                                  const meta = getBulkDeadlineMeta(dl);
                                  const textCl =
                                    meta.status === "overdue" && planned > 0
                                      ? "text-red-400"
                                      : meta.status === "today" && planned > 0
                                      ? "text-amber-400"
                                      : "text-slate-100";
                                  const bgCl =
                                    meta.status === "overdue" && planned > 0
                                      ? "bg-red-950/40"
                                      : meta.status === "today" && planned > 0
                                      ? "bg-amber-950/40"
                                      : "";
                                  const compCl =
                                    pct >= 100
                                      ? "text-emerald-400"
                                      : pct >= 60
                                      ? "text-blue-400"
                                      : pct >= 30
                                      ? "text-amber-400"
                                      : comp > 0
                                      ? "text-red-400"
                                      : "text-slate-600";
                                  const barCl =
                                    pct >= 100
                                      ? "bg-emerald-400"
                                      : pct >= 60
                                      ? "bg-blue-400"
                                      : pct >= 30
                                      ? "bg-amber-400"
                                      : "bg-red-400";
                                  return (
                                    <td
                                      key={dl}
                                      className={`px-3 py-2.5 text-center border-r border-slate-800 ${bgCl}`}
                                    >
                                      <div className="flex flex-col items-center gap-0.5">
                                        <span className={`text-sm font-black ${textCl}`}>
                                          {planned > 0 ? planned.toLocaleString() : "—"}
                                        </span>
                                        {planned > 0 && (
                                          <>
                                            <div className="w-full h-[3px] rounded-full bg-slate-700 overflow-hidden">
                                              <div
                                                className={`h-full rounded-full ${barCl}`}
                                                style={{ width: `${pct}%` }}
                                              />
                                            </div>
                                            <span className={`text-[9px] font-bold ${compCl}`}>
                                              {comp > 0
                                                ? `✓ ${comp.toLocaleString()} · ${pct}%`
                                                : "—"}
                                            </span>
                                          </>
                                        )}
                                      </div>
                                    </td>
                                  );
                                })}
                                {/* Grand total column */}
                                <td className="px-4 py-3 text-center bg-orange-700">
                                  <div className="flex flex-col items-center gap-0.5">
                                    <span className="text-base font-black text-white">
                                      {grandTotal.toLocaleString()}
                                    </span>
                                    <div className="w-full h-[3px] rounded-full bg-orange-500/40 overflow-hidden">
                                      <div
                                        className={`h-full rounded-full ${oBar}`}
                                        style={{ width: `${oPct}%` }}
                                      />
                                    </div>
                                    <span
                                      className={`text-[9px] font-bold ${
                                        oPct >= 100
                                          ? "text-emerald-400"
                                          : oPct >= 60
                                          ? "text-blue-300"
                                          : oPct >= 30
                                          ? "text-amber-300"
                                          : "text-red-300"
                                      }`}
                                    >
                                      ✓ {grandComp.toLocaleString()} · {oPct}%
                                    </span>
                                  </div>
                                </td>
                              </tr>
                            );
                          })()}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* ── Footer ── */}
                <div className="flex flex-col sm:flex-row items-center justify-between gap-3 px-6 py-3 bg-slate-50 dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 flex-shrink-0">
                  <div className="flex items-center gap-2 text-[11px]">
                    <span className="w-2 h-2 rounded-full bg-orange-500 animate-pulse" />
                    <span>
                      Live intelligence from {channelFiltered.length} active {channelLabel} tickets · Priority Rule: Revised Deadline takes precedence over Original Deadline.
                    </span>
                  </div>

                  <div className="flex items-center gap-3">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={handleBulkExportCSV}
                      className="text-xs font-semibold gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Export Spreadsheet
                    </Button>
                    <Button
                      variant="default"
                      size="sm"
                      onClick={() => setBulkMatrixOpen(false)}
                      className="bg-slate-900 hover:bg-slate-800 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-100 text-xs font-bold px-4"
                    >
                      Close Matrix
                    </Button>
                  </div>
                </div>
              </div>
            );
          })()}
        </DialogContent>
        )}
      </Dialog>

      <BulkHamleysPoDialog
        open={bulkHamleysDialogOpen}
        onOpenChange={setBulkHamleysDialogOpen}
        users={allUsers}
        onSuccess={() => {
          if (onRefresh) onRefresh();
        }}
      />
    </div>
  );
}
