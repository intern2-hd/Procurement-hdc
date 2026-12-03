"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { useState, useMemo, useEffect, useCallback } from "react";
import { toast } from "sonner";
import {
  ArrowLeft,
  Calendar,
  Clock,
  ShieldCheck,
  User as UserIcon,
  Upload,
  Trash2,
  CheckCircle,
  XCircle,
  Save,
  FileText,
  FileEdit,
  Edit2,
  Edit3,
  AlertTriangle,
  MessageSquare,
  Plus,
  Send,
  Layers,
  Sparkles,
  RefreshCcw,
  ExternalLink,
  ChevronRight,
  Flame,
  CheckCircle2,
  Clipboard,
  Copy,
  Image as ImageIcon,
  Eye,
  Lock,
  Palette,
  Tag,
  Calculator,
  Percent,
  Search,
  Mail,
  Filter,
  ArrowUpDown,
  SlidersHorizontal,
  PlusCircle,
  FileSpreadsheet,
  Link2,
} from "lucide-react";
import useStore from "@/stores/authStore";
import { NpdTicketServices } from "@/middleware/services/project-house/NpdTicketServices";
import { NpdTaskTemplateServices } from "@/middleware/services/project-house/NpdTaskTemplateServices";
import { UsersService, ProductsService } from "@/middleware";
import { formatDateGlobal } from "@/components/ui/GlobalDateFormat";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Combobox } from "@/components/ui/combobox";
import NpdCostingTab from "@/components/project/NpdCostingTab";
import NpdMarginCalculatorTab from "@/components/project/NpdMarginCalculatorTab";
import NpdSkuSupplyChainTracker, { TaskSkuSelection } from "@/components/project/NpdSkuSupplyChainTracker";
import ApplyTaskTemplateModal from "@/components/project/ApplyTaskTemplateModal";
import NpdTaskExcelImportModal, { ParsedExcelTaskRow } from "@/components/project/NpdTaskExcelImportModal";
import LinkTasksAcrossTicketsModal from "@/components/project/LinkTasksAcrossTicketsModal";

const STANDARD_TASK_PRESETS = [
  { title: "Fabric & Trim Sourcing", type: "Procurement" },
  { title: "Pattern & Sample Making", type: "Production" },
  { title: "Packaging Artwork & Dielines", type: "Creative" },
  { title: "BOM & Costing Finalization", type: "Procurement" },
  { title: "Fit, Wear & QC Testing", type: "Production" },
  { title: "PDP Photography & Assets", type: "Marketing" },
  { title: "Product Barcoding & Master Setup", type: "Marketing" },
];

const TASK_TYPES = [
  { value: "Procurement", label: "Procurement", color: "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800", icon: "🛒" },
  { value: "Production", label: "Production", color: "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800", icon: "⚙️" },
  { value: "Marketing", label: "Marketing", color: "bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950/40 dark:text-purple-300 dark:border-purple-800", icon: "📢" },
  { value: "Creative", label: "Creative", color: "bg-pink-50 text-pink-700 border-pink-200 dark:bg-pink-950/40 dark:text-pink-300 dark:border-pink-800", icon: "🎨" },
  { value: "General", label: "General", color: "bg-gray-100 text-gray-700 border-gray-200 dark:bg-gray-800 dark:text-gray-300 dark:border-gray-700", icon: "📋" },
];

function getTaskTypeBadge(type?: string): string {
  const t = (type || "").toLowerCase();
  if (t.includes("procure")) return "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800";
  if (t.includes("produc") || t.includes("mfg")) return "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800";
  if (t.includes("market")) return "bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950/40 dark:text-purple-300 dark:border-purple-800";
  if (t.includes("creat") || t.includes("design")) return "bg-pink-50 text-pink-700 border-pink-200 dark:bg-pink-950/40 dark:text-pink-300 dark:border-pink-800";
  return "bg-gray-100 text-gray-700 border-gray-200 dark:bg-gray-800 dark:text-gray-300 dark:border-gray-700";
}

function getTaskTypeIcon(type?: string): string {
  const t = (type || "").toLowerCase();
  if (t.includes("procure")) return "🛒";
  if (t.includes("produc") || t.includes("mfg")) return "⚙️";
  if (t.includes("market")) return "📢";
  if (t.includes("creat") || t.includes("design")) return "🎨";
  return "📋";
}

const ALLOWED_APPROVERS = [
  "vivek.pawar@hairdramacompany.com",
  "aarti@hairdramacompany.com",
  "manas@hairdramacompany.com",
  "admin@admin.com",
];

// Helper to format task owner name to first name or first word before . or @ in email
function getTaskOwnerDisplayName(name?: string | null, email?: string | null): string {
  if (name && name.trim()) {
    const trimmed = name.trim();
    if (!trimmed.includes("@")) {
      const firstWord = trimmed.split(/\s+/)[0];
      if (firstWord) return firstWord;
    }
  }
  if (email && email.trim()) {
    const localPart = email.trim().split("@")[0] || "";
    const firstWord = localPart.split(/[._-]/)[0];
    if (firstWord) {
      return firstWord.charAt(0).toUpperCase() + firstWord.slice(1);
    }
  }
  return "Unassigned";
}

const TicketDetailSkeleton = () => (
  <div className="container mx-auto py-8 px-4 space-y-6 animate-pulse">
    <div className="h-6 bg-gray-200 dark:bg-gray-800 rounded w-32"></div>
    <div className="h-40 bg-gray-200 dark:bg-gray-800 rounded-2xl w-full"></div>
    <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
      <div className="h-60 bg-gray-200 dark:bg-gray-800 rounded-2xl md:col-span-2"></div>
      <div className="h-60 bg-gray-200 dark:bg-gray-800 rounded-2xl"></div>
    </div>
  </div>
);

export default function NpdTicketDetailPage() {
  const params = useParams();
  const router = useRouter();
  const ticketId = Number(params.id);
  const queryClient = useQueryClient();

  const user = useStore((state) => state.user);
  const userRole = user?.role;
  const userEmail = (user?.email || "").toLowerCase().trim();
  const numericUserRole = Number(userRole);
  const isDevOrAdmin =
    numericUserRole === 1 || // Admin
    numericUserRole === 7 || // Dev
    userEmail === "admin@admin" ||
    userEmail === "admin@admin.com" ||
    userEmail === "utsav@hairdramacompany.com" ||
    userEmail === "vivek.pawar@hairdramacompany.com";

  const [isUploading, setIsUploading] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
  const [isActionLoading, setIsActionLoading] = useState(false);

  // Edit Mode state
  const [isEditMode, setIsEditMode] = useState(false);
  const [editStatus, setEditStatus] = useState("");
  const [editRevisedDeadline, setEditRevisedDeadline] = useState("");
  const [editRemarks, setEditRemarks] = useState("");
  const [editCollection, setEditCollection] = useState("");

  // Main Unified Workspace Tab: 'tasks' | 'moodboard' | 'costing' | 'margin'
  const [activeTab, setActiveTab] = useState<"tasks" | "moodboard" | "costing" | "margin">("tasks");

  // Moodboard Tab: 'moodboard' | 'brief'
  const [stage2Tab, setStage2Tab] = useState<"moodboard" | "brief">("moodboard");
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [previewMedia, setPreviewMedia] = useState<{ url: string; name: string; isVideo: boolean } | null>(null);

  // Task Filter state
  const [taskFilter, setTaskFilter] = useState<"all" | "pending" | "in_progress" | "overdue" | "completed">("all");
  const [taskTypeFilter, setTaskTypeFilter] = useState<string>("all");
  const [taskChannelFilter, setTaskChannelFilter] = useState<string>("all");
  const [taskOwnerFilter, setTaskOwnerFilter] = useState<string>("all");
  const [taskDeadlineFilter, setTaskDeadlineFilter] = useState<
    "all" | "overdue" | "due_today" | "next_7_days" | "this_month" | "has_revised" | "custom"
  >("all");
  const [taskDeadlineFrom, setTaskDeadlineFrom] = useState<string>("");
  const [taskDeadlineTo, setTaskDeadlineTo] = useState<string>("");
  const [taskSearchQuery, setTaskSearchQuery] = useState<string>("");
  const [taskSortBy, setTaskSortBy] = useState<"order" | "deadline_asc" | "deadline_desc">("order");
  const [taskHasImagesOnly, setTaskHasImagesOnly] = useState<boolean>(false);

  // Task Templates & Excel Import Dialogs
  const [isApplyTemplateOpen, setIsApplyTemplateOpen] = useState(false);
  const [isApplyingTemplate, setIsApplyingTemplate] = useState(false);
  const [isExcelImportOpen, setIsExcelImportOpen] = useState(false);
  const [isExcelImporting, setIsExcelImporting] = useState(false);
  const [pushToTemplateTask, setPushToTemplateTask] = useState<any>(null);
  const [pushTargetTemplateId, setPushTargetTemplateId] = useState<string>("");
  const [isPushingToTemplate, setIsPushingToTemplate] = useState(false);

  // Cross-Ticket Task Linking & Task SKU Selection
  const [isLinkFromTicketOpen, setIsLinkFromTicketOpen] = useState(false);
  const [linkToTicketsTask, setLinkToTicketsTask] = useState<any>(null);
  const [taskSkuSearch, setTaskSkuSearch] = useState("");
  const [crossTicketSearch, setCrossTicketSearch] = useState("");

  // Reminder Dialog State
  const [isReminderDialogOpen, setIsReminderDialogOpen] = useState(false);
  const [isSendingReminders, setIsSendingReminders] = useState(false);

  // Task Dialogs State
  const [isCreateTaskOpen, setIsCreateTaskOpen] = useState(false);
  const [isEditTaskOpen, setIsEditTaskOpen] = useState(false);
  const [isRemarksOpen, setIsRemarksOpen] = useState(false);
  const [selectedTask, setSelectedTask] = useState<any>(null);

  // Task Form State
  const [taskForm, setTaskForm] = useState<{
    task_details: string;
    owner_id: string;
    designated_manager_id: string;
    deadline: string;
    revised_deadline: string;
    status: string;
    task_type: string;
    channel: string;
    collection_part: string;
    sync_to_template: boolean;
    sync_template_id: string;
    stage_order: number;
    reference_images: Array<any>;
    linked_skus: TaskSkuSelection[];
    also_link_to_ticket_ids: number[];
    sync_linked_status: boolean;
  }>({
    task_details: "",
    owner_id: "",
    designated_manager_id: "",
    deadline: "",
    revised_deadline: "",
    status: "Pending",
    task_type: "General",
    channel: "General",
    collection_part: "",
    sync_to_template: false,
    sync_template_id: "",
    stage_order: 1,
    reference_images: [],
    linked_skus: [],
    also_link_to_ticket_ids: [],
    sync_linked_status: false,
  });
  const [isUploadingTaskImages, setIsUploadingTaskImages] = useState(false);
  const [isSavingTask, setIsSavingTask] = useState(false);
  const [activePreviewImage, setActivePreviewImage] = useState<{ url: string; name?: string } | null>(null);

  // Remarks Form State
  const [newRemarkText, setNewRemarkText] = useState("");
  const [isSubmittingRemark, setIsSubmittingRemark] = useState(false);

  // Query: Ticket Details
  const {
    data: ticketRes,
    isLoading,
    refetch,
  } = useQuery({
    queryKey: ["npd-ticket", ticketId],
    queryFn: () => NpdTicketServices.getNpdTicketDetails(ticketId),
    enabled: !!ticketId,
  });
  const ticket = ticketRes?.data || ticketRes;

  // Query: Users List
  const { data: usersRes } = useQuery({
    queryKey: ["users-dropdown"],
    queryFn: () => UsersService.getAllUser(),
    staleTime: 1000 * 60 * 10,
  });

  // Query: NPD Task Templates & Meta
  const { data: taskTemplates = [] } = useQuery({
    queryKey: ["npd-task-templates-published"],
    queryFn: () => NpdTaskTemplateServices.getAllTemplates({ status: "Published" }),
    staleTime: 1000 * 60 * 2,
  });
  const { data: templateMeta } = useQuery({
    queryKey: ["npd-task-template-meta"],
    queryFn: () => NpdTaskTemplateServices.getMeta(),
    staleTime: 1000 * 60 * 5,
  });
  const templateChannels = templateMeta?.channels || [
    "General",
    "Blinkit",
    "Swiggy",
    "Amazon-Fba",
    "Myntra-Sjit",
    "Retails-Stores",
    "Hamleys-Stores",
    "Export-orders",
    "Amazon-Exports",
    "Broadway",
    "Aza-Fashion",
    "D2C",
    "Other",
  ];
  // Query: NPD Tasks
  const {
    data: tasks = [],
    isLoading: isTasksLoading,
    refetch: refetchTasks,
  } = useQuery({
    queryKey: ["npd-tasks", ticketId],
    queryFn: () => NpdTicketServices.getTasks(ticketId),
    enabled: !!ticketId,
  });

  const appliedTemplateIds: number[] = useMemo(() => {
    const fromTicket = Array.isArray(ticket?.applied_template_ids)
      ? ticket.applied_template_ids
      : [];
    const fromTasks = (tasks || [])
      .map((t: any) => t.template_id)
      .filter((id: any) => typeof id === "number");
    return Array.from(new Set([...fromTicket, ...fromTasks]));
  }, [ticket?.applied_template_ids, tasks]);

  // Query: Linked SKUs
  const {
    data: linkedProducts = [],
    isLoading: isProductsLoading,
    refetch: refetchProducts,
  } = useQuery({
    queryKey: ["npd-ticket-products", ticketId],
    queryFn: () => NpdTicketServices.getTicketProducts(ticketId),
    enabled: !!ticketId,
  });

  // Reuse supply chain status query so tasks can tag Main SKUs, BOM components, Raw Materials & Packaging SKUs
  const { data: ticketSupplyChainData } = useQuery({
    queryKey: ["npd-skus-supply-chain-status", ticketId],
    queryFn: async () => {
      const res = await NpdTicketServices.getNpdSkusSupplyChainStatus(ticketId);
      return res?.data ?? res;
    },
    enabled: !!ticketId,
    staleTime: 1000 * 30,
  });

  const ticketSkuOptions: TaskSkuSelection[] = useMemo(() => {
    const map = new Map<string, TaskSkuSelection>();
    const addItem = (item: any, fallbackType?: string) => {
      const sku = String(item?.sku || "").trim();
      if (!sku || map.has(sku)) return;
      map.set(sku, {
        product_id: item?.product_id ?? item?.id ?? null,
        sku,
        name: String(item?.name || "").trim(),
        type: item?.type || fallbackType || null,
      });
    };

    const items = Array.isArray(ticketSupplyChainData?.items) ? ticketSupplyChainData.items : [];
    items.forEach((parent: any) => {
      addItem(parent, parent?.type || "FG");
      (parent?.bom_components || []).forEach((comp: any) => {
        addItem(comp, comp?.type || "component");
        (comp?.bom_components || []).forEach((sub: any) => addItem(sub, sub?.type || "raw_material"));
        (comp?.packaging_materials || []).forEach((pk: any) => addItem(pk, pk?.type || "packaging"));
      });
      (parent?.packaging_materials || []).forEach((pk: any) => addItem(pk, pk?.type || "packaging"));
    });

    const packagingItems = Array.isArray(ticketSupplyChainData?.packaging_items)
      ? ticketSupplyChainData.packaging_items
      : [];
    packagingItems.forEach((pk: any) => addItem(pk, pk?.type || "packaging"));

    (Array.isArray(linkedProducts) ? linkedProducts : []).forEach((p: any) =>
      addItem(p, p?.type || "FG")
    );

    return Array.from(map.values());
  }, [ticketSupplyChainData, linkedProducts]);

  // All NPD tickets for cross-ticket task linking inside Create Task modal
  const { data: allTicketsForLinking = [] } = useQuery({
    queryKey: ["npd-tickets-all-for-linking"],
    queryFn: async () => {
      const res = await NpdTicketServices.getAllNpdTickets();
      return Array.isArray(res) ? res : [];
    },
    enabled: isCreateTaskOpen,
    staleTime: 1000 * 60,
  });

  const otherTicketsForLinking = useMemo(() => {
    const q = crossTicketSearch.trim().toLowerCase();
    return (allTicketsForLinking || []).filter((t: any) => {
      if (Number(t.id) === Number(ticketId)) return false;
      if (!["In-Progress", "Pending Approval"].includes(t.status)) return false;
      if (!q) return true;
      return (
        String(t.id).includes(q) ||
        (t.project_name || "").toLowerCase().includes(q) ||
        (t.main_sku || "").toLowerCase().includes(q) ||
        (t.collection || "").toLowerCase().includes(q)
      );
    });
  }, [allTicketsForLinking, ticketId, crossTicketSearch]);

  // Link Existing SKU Modal State
  const [isLinkSkuModalOpen, setIsLinkSkuModalOpen] = useState(false);
  const [selectedLinkProductId, setSelectedLinkProductId] = useState("");
  const [linkBomChecked, setLinkBomChecked] = useState(true);
  const [isSubmittingLinkSku, setIsSubmittingLinkSku] = useState(false);

  // Products list for linking
  const { data: allProductsForLink = [] } = useQuery({
    queryKey: ["all-products-for-ticket-link"],
    queryFn: async () => {
      try {
        const res = await ProductsService.getAllProducts();
        return Array.isArray(res) ? res : [];
      } catch (err) {
        console.error("Failed to load products for link:", err);
        return [];
      }
    },
    enabled: isLinkSkuModalOpen,
  });

  const productLinkOptions = useMemo(() => {
    return allProductsForLink.map((p: any) => {
      const isLinkedToThis = p.npd_ticket_id === Number(ticketId);
      const tag = isLinkedToThis ? `(Already Linked #${ticketId}) ` : "";
      return {
        value: String(p.id),
        label: `${tag}${p.sku || ""} | ${p.name || ""} [${p.type || "FG"}]`.trim(),
      };
    });
  }, [allProductsForLink, ticketId]);

  const selectedLinkProductObj = useMemo(() => {
    if (!selectedLinkProductId) return null;
    return allProductsForLink.find((p: any) => String(p.id) === String(selectedLinkProductId)) || null;
  }, [allProductsForLink, selectedLinkProductId]);

  const handleLinkProductToTicket = async () => {
    if (!selectedLinkProductId) {
      toast.error("Please select a product SKU to link");
      return;
    }
    setIsSubmittingLinkSku(true);
    try {
      const res = await NpdTicketServices.linkSkuToTicket(Number(ticketId), {
        product_id: Number(selectedLinkProductId),
        link_bom_components: linkBomChecked,
      });
      toast.success(res?.message || "SKU successfully linked to NPD Ticket!");
      setIsLinkSkuModalOpen(false);
      setSelectedLinkProductId("");
      refetchProducts();
      queryClient.invalidateQueries({ queryKey: ["npd-skus-supply-chain-status", ticketId] });
      queryClient.invalidateQueries({ queryKey: ["npd-tasks", ticketId] });
    } catch (err: any) {
      toast.error(err?.message || "Failed to link SKU to NPD Ticket");
    } finally {
      setIsSubmittingLinkSku(false);
    }
  };

  const handleUnlinkProductFromTicket = async (prodId: number, skuCode: string) => {
    if (!confirm(`Are you sure you want to unlink ${skuCode} from NPD Ticket #${ticketId}?`)) return;
    try {
      const res = await NpdTicketServices.unlinkSkuFromTicket(Number(ticketId), {
        product_id: prodId,
        unlink_bom_components: false,
      });
      toast.success(res?.message || "SKU unlinked successfully");
      refetchProducts();
      queryClient.invalidateQueries({ queryKey: ["npd-skus-supply-chain-status", ticketId] });
    } catch (err: any) {
      toast.error(err?.message || "Failed to unlink SKU");
    }
  };

  // Query: Creative Brief
  const { data: briefRes } = useQuery({
    queryKey: ["creative-brief", ticketId],
    queryFn: () => NpdTicketServices.getCreativeBrief(ticketId),
    enabled: !!ticketId,
  });
  const existingBrief = briefRes?.data || briefRes;

  // Derived users list for task assignments
  const usersList: any[] = useMemo(() => {
    const raw = (usersRes as any)?.data ?? usersRes;
    if (Array.isArray(raw)) {
      return [...raw].sort((a: any, b: any) =>
        (a.name || a.email || "").localeCompare(b.name || b.email || "")
      );
    }
    return [];
  }, [usersRes]);

  // Options for searchable user Combobox
  const userOptions = useMemo(() => {
    return usersList.map((u: any) => ({
      value: String(u.id),
      label: u.name ? `${u.name} (${u.email})` : u.email,
    }));
  }, [usersList]);

  // Find designated department owner (Creative: Sanket, Procurement: Bhavin, Production: Kusum, Marketing: Aarti)
  const getDepartmentOwnerId = (dept: string): string => {
    const d = (dept || "").toLowerCase();
    let target = "";
    if (d.includes("creat") || d.includes("design")) target = "sanket";
    else if (d.includes("procure")) target = "bhavin";
    else if (d.includes("produc") || d.includes("mfg")) target = "kusum";
    else if (d.includes("market")) target = "aarti";

    if (!target) return "";
    const found = usersList.find((u: any) =>
      (u.email || "").toLowerCase().includes(target) ||
      (u.name || "").toLowerCase().includes(target)
    );
    return found ? String(found.id) : "";
  };

  // Task filtering & counts (hooks must run unconditionally before any early returns)
  const taskCounts = useMemo(() => {
    const total = tasks.length;
    const completed = tasks.filter((t: any) => t.status === "Completed").length;
    const inProgressTasks = tasks.filter((t: any) => t.status === "In Progress");
    const inProgress = inProgressTasks.length;
    const inProgressOverdue = inProgressTasks.filter((t: any) => t.is_overdue).length;

    const overdueStatus = tasks.filter(
      (t: any) => t.status === "Overdue" || t.status === "Escalated"
    ).length;
    const pastDueActive = tasks.filter(
      (t: any) =>
        t.is_overdue &&
        t.status !== "Completed" &&
        t.status !== "Overdue" &&
        t.status !== "Escalated"
    ).length;
    const overdue = overdueStatus + pastDueActive;

    // Count Pending / On Hold strictly so Overdue / Escalated tasks are not double-counted under Pending
    const onHold = tasks.filter((t: any) => t.status === "On Hold").length;
    const pendingOnly = tasks.filter((t: any) => t.status === "Pending").length;
    const pending = pendingOnly + onHold;
    const withImages = tasks.filter((t: any) => Array.isArray(t.reference_images) && t.reference_images.length > 0).length;
    return {
      total,
      completed,
      inProgress,
      inProgressOverdue,
      overdue,
      overdueStatus,
      pastDueActive,
      pending,
      onHold,
      withImages,
    };
  }, [tasks]);

  // Unique owners present in the actual tasks list
  const uniqueTaskOwners = useMemo(() => {
    const map = new Map<string, { id: string; name: string; email: string }>();
    tasks.forEach((t: any) => {
      const id = String(t.owner_id || "");
      if (id && !map.has(id)) {
        map.set(id, {
          id,
          name: getTaskOwnerDisplayName(t.owner_name, t.owner_email),
          email: t.owner_email || "",
        });
      }
    });
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [tasks]);

  // Tasks & owners with pending work for reminder email dispatch
  const pendingTasks = useMemo(() => {
    return tasks.filter((t: any) => t.status !== "Completed");
  }, [tasks]);

  const ownersWithPendingTasks = useMemo(() => {
    const map = new Map<string, { id: string; name: string; email: string; taskCount: number }>();
    pendingTasks.forEach((t: any) => {
      const id = String(t.owner_id || "");
      if (id) {
        if (!map.has(id)) {
          map.set(id, {
            id,
            name: getTaskOwnerDisplayName(t.owner_name, t.owner_email),
            email: t.owner_email || "",
            taskCount: 1,
          });
        } else {
          map.get(id)!.taskCount += 1;
        }
      }
    });
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [pendingTasks]);

  const handleSendReminders = async () => {
    setIsSendingReminders(true);
    const toastId = toast.loading("Dispatching reminder emails to task owners...");
    try {
      const res = await NpdTicketServices.sendTaskReminders(ticketId);
      toast.success(res?.message || "Task status reminders sent successfully!", { id: toastId });
      setIsReminderDialogOpen(false);
    } catch (err: any) {
      toast.error(err?.message || "Failed to send reminders", { id: toastId });
    } finally {
      setIsSendingReminders(false);
    }
  };

  const filteredTasks = useMemo(() => {
    let result = [...tasks];
    if (taskFilter === "completed") {
      result = result.filter((t: any) => t.status === "Completed");
    } else if (taskFilter === "in_progress") {
      result = result.filter((t: any) => t.status === "In Progress");
    } else if (taskFilter === "overdue") {
      result = result.filter(
        (t: any) =>
          t.status === "Overdue" ||
          t.status === "Escalated" ||
          (t.is_overdue && t.status !== "Completed")
      );
    } else if (taskFilter === "pending") {
      result = result.filter((t: any) => t.status === "Pending" || t.status === "On Hold");
    }

    if (taskOwnerFilter !== "all") {
      result = result.filter((t: any) => String(t.owner_id) === taskOwnerFilter);
    }

    if (taskTypeFilter !== "all") {
      result = result.filter((t: any) => (t.task_type || "General").toLowerCase() === taskTypeFilter.toLowerCase());
    }

    if (taskChannelFilter !== "all") {
      result = result.filter(
        (t: any) => (t.channel || "General").toLowerCase() === taskChannelFilter.toLowerCase()
      );
    }

    if (taskDeadlineFilter !== "all") {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const nextWeek = new Date(today);
      nextWeek.setDate(nextWeek.getDate() + 7);
      const thisMonthEnd = new Date(today.getFullYear(), today.getMonth() + 1, 0);
      thisMonthEnd.setHours(23, 59, 59, 999);

      if (taskDeadlineFilter === "has_revised") {
        result = result.filter((t: any) => Boolean(t.revised_deadline));
      } else if (taskDeadlineFilter === "custom") {
        if (taskDeadlineFrom || taskDeadlineTo) {
          result = result.filter((t: any) => {
            const eff = t.revised_deadline || t.deadline;
            if (!eff) return false;
            const d = new Date(eff);
            d.setHours(0, 0, 0, 0);
            if (taskDeadlineFrom) {
              const s = new Date(taskDeadlineFrom);
              s.setHours(0, 0, 0, 0);
              if (d < s) return false;
            }
            if (taskDeadlineTo) {
              const e = new Date(taskDeadlineTo);
              e.setHours(23, 59, 59, 999);
              if (d > e) return false;
            }
            return true;
          });
        }
      } else {
        result = result.filter((t: any) => {
          const eff = t.revised_deadline || t.deadline;
          if (!eff) return false;
          const d = new Date(eff);
          d.setHours(0, 0, 0, 0);
          if (taskDeadlineFilter === "overdue") {
            return t.status !== "Completed" && (t.is_overdue || d.getTime() < today.getTime());
          }
          if (taskDeadlineFilter === "due_today") {
            return d.getTime() === today.getTime();
          }
          if (taskDeadlineFilter === "next_7_days") {
            return d >= today && d <= nextWeek;
          }
          if (taskDeadlineFilter === "this_month") {
            return d >= today && d <= thisMonthEnd;
          }
          return true;
        });
      }
    }

    if (taskHasImagesOnly) {
      result = result.filter((t: any) => Array.isArray(t.reference_images) && t.reference_images.length > 0);
    }

    if (taskSearchQuery.trim()) {
      const q = taskSearchQuery.toLowerCase().trim();
      result = result.filter((t: any) => {
        const details = (t.task_details || "").toLowerCase();
        const ownerName = (t.owner_name || "").toLowerCase();
        const ownerEmail = (t.owner_email || "").toLowerCase();
        const mgrName = (t.designated_manager_name || "").toLowerCase();
        const status = (t.status || "").toLowerCase();
        const chName = (t.channel || "").toLowerCase();
        const colPart = (t.collection_part || "").toLowerCase();
        const tplName = (t.template_name || "").toLowerCase();
        const linkedSkusStr = Array.isArray(t.linked_skus)
          ? t.linked_skus.map((s: any) => `${s.sku || ""} ${s.name || ""}`).join(" ").toLowerCase()
          : "";
        const linkedSrcStr = (t.linked_source_ticket_name || "").toLowerCase();
        return (
          details.includes(q) ||
          ownerName.includes(q) ||
          ownerEmail.includes(q) ||
          mgrName.includes(q) ||
          status.includes(q) ||
          chName.includes(q) ||
          colPart.includes(q) ||
          tplName.includes(q) ||
          linkedSkusStr.includes(q) ||
          linkedSrcStr.includes(q)
        );
      });
    }

    // Sort order
    if (taskSortBy === "deadline_asc") {
      result.sort((a: any, b: any) => {
        const dateA = a.revised_deadline || a.deadline || "9999-99-99";
        const dateB = b.revised_deadline || b.deadline || "9999-99-99";
        return dateA.localeCompare(dateB);
      });
    } else if (taskSortBy === "deadline_desc") {
      result.sort((a: any, b: any) => {
        const dateA = a.revised_deadline || a.deadline || "";
        const dateB = b.revised_deadline || b.deadline || "";
        return dateB.localeCompare(dateA);
      });
    } else {
      result.sort((a: any, b: any) => (Number(a.stage_order) || 0) - (Number(b.stage_order) || 0));
    }

    return result;
  }, [tasks, taskFilter, taskTypeFilter, taskChannelFilter, taskOwnerFilter, taskDeadlineFilter, taskDeadlineFrom, taskDeadlineTo, taskHasImagesOnly, taskSearchQuery, taskSortBy]);

  // Authorization flags
  const isOwner = !!(user && ticket && user.id === ticket.owner_id);
  const isApprover = !!(user?.email && ALLOWED_APPROVERS.includes(user.email));
  const isAdmin = userRole === 1 || userRole === 7;

  // Asset upload handler supporting multiple files and clipboard
  const uploadAssetFiles = useCallback(async (files: File[]) => {
    if (!files || files.length === 0) return;
    if (!isOwner && !isAdmin) {
      toast.error("Only ticket owner or admin can upload moodboard assets.");
      return;
    }

    setIsUploading(true);
    const toastId = toast.loading(`Uploading ${files.length} moodboard asset(s)...`);
    let successCount = 0;
    let failCount = 0;

    try {
      for (const file of files) {
        try {
          await NpdTicketServices.uploadAttachment(ticketId, file);
          successCount++;
        } catch (err: any) {
          console.error("Failed to upload file:", file.name, err);
          failCount++;
        }
      }

      if (successCount > 0) {
        toast.success(
          `${successCount} asset${successCount > 1 ? "s" : ""} uploaded successfully!`,
          { id: toastId }
        );
        refetch();
        queryClient.invalidateQueries({ queryKey: ["npd-tickets"] });
      } else {
        toast.error("Failed to upload asset(s). Please try again.", { id: toastId });
      }
    } finally {
      setIsUploading(false);
    }
  }, [ticketId, isOwner, isAdmin, refetch, queryClient]);

  // Global Clipboard (Ctrl+V) listener for Moodboard screenshots / images
  useEffect(() => {
    const handleGlobalPaste = async (e: ClipboardEvent) => {
      // Don't intercept when user is typing in inputs or textareas
      const target = e.target as HTMLElement;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }

      const items = e.clipboardData?.items;
      if (!items || items.length === 0) return;

      const filesToUpload: File[] = [];
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (item.type.startsWith("image/")) {
          const file = item.getAsFile();
          if (file) {
            const ext = file.type.split("/")[1] || "png";
            const namedFile = new File(
              [file],
              `pasted_moodboard_${Date.now()}_${i + 1}.${ext}`,
              { type: file.type }
            );
            filesToUpload.push(namedFile);
          }
        }
      }

      if (filesToUpload.length > 0) {
        e.preventDefault();
        await uploadAssetFiles(filesToUpload);
      }
    };

    window.addEventListener("paste", handleGlobalPaste);
    return () => {
      window.removeEventListener("paste", handleGlobalPaste);
    };
  }, [uploadAssetFiles]);

  if (isLoading) return <TicketDetailSkeleton />;
  if (!ticket) {
    return (
      <div className="container mx-auto py-12 text-center text-gray-500">
        <p className="text-xl font-bold">Ticket not found</p>
        <button
          onClick={() => router.push("/project-house/npd-tickets")}
          className="mt-4 text-blue-600 hover:underline"
        >
          Back to list
        </button>
      </div>
    );
  }

  // Initialize edit fields
  const startEditing = () => {
    setEditStatus(ticket.status);
    setEditRevisedDeadline(ticket.revised_deadline || "");
    setEditRemarks(ticket.remarks || "");
    setEditCollection(ticket.collection || "Winter collection 2026-27");
    setIsEditMode(true);
  };

  const handleUpdate = async () => {
    setIsUpdating(true);
    try {
      await NpdTicketServices.updateNpdTicket(ticketId, {
        status: editStatus,
        revised_deadline: editRevisedDeadline || undefined,
        remarks: editRemarks,
        collection: editCollection || undefined,
      });
      toast.success("Ticket updated successfully!");
      setIsEditMode(false);
      refetch();
      queryClient.invalidateQueries({ queryKey: ["npd-tickets"] });
    } catch (err: any) {
      toast.error(err.message || "Failed to update ticket");
    } finally {
      setIsUpdating(false);
    }
  };

  const handleApprove = async () => {
    setIsActionLoading(true);
    try {
      await NpdTicketServices.approveNpdTicket(ticketId);
      toast.success("NPD Ticket Approved! (Stage 1 Done)");
      refetch();
      queryClient.invalidateQueries({ queryKey: ["npd-tickets"] });
    } catch (err: any) {
      toast.error(err.message || "Failed to approve ticket");
    } finally {
      setIsActionLoading(false);
    }
  };

  const handleReject = async () => {
    setIsActionLoading(true);
    try {
      await NpdTicketServices.rejectNpdTicket(ticketId);
      toast.error("NPD Ticket Rejected");
      refetch();
      queryClient.invalidateQueries({ queryKey: ["npd-tickets"] });
    } catch (err: any) {
      toast.error(err.message || "Failed to reject ticket");
    } finally {
      setIsActionLoading(false);
    }
  };

  const handleApproveMoodboard = async () => {
    setIsActionLoading(true);
    try {
      await NpdTicketServices.approveMoodboard(ticketId);
      toast.success("Stage 2 Approved! (Moodboard & Brief Signed Off)");
      refetch();
      refetchTasks();
      queryClient.invalidateQueries({ queryKey: ["npd-tickets"] });
    } catch (err: any) {
      toast.error(err.message || "Failed to approve Stage 2");
    } finally {
      setIsActionLoading(false);
    }
  };

  const handleRejectMoodboard = async () => {
    setIsActionLoading(true);
    try {
      await NpdTicketServices.rejectMoodboard(ticketId);
      toast.error("Stage 2 Rejected");
      refetch();
      queryClient.invalidateQueries({ queryKey: ["npd-tickets"] });
    } catch (err: any) {
      toast.error(err.message || "Failed to reject Stage 2");
    } finally {
      setIsActionLoading(false);
    }
  };

  const handlePasteFromClipboard = async () => {
    if (!isOwner && !isAdmin) {
      toast.error("Only ticket owner or admin can upload moodboard assets.");
      return;
    }

    if (!navigator.clipboard || !navigator.clipboard.read) {
      toast.info(
        "Direct clipboard access is restricted by your browser. Simply press Ctrl+V anywhere on this page to paste your image!"
      );
      return;
    }

    try {
      const clipboardItems = await navigator.clipboard.read();
      const filesToUpload: File[] = [];

      for (const item of clipboardItems) {
        const imageType = item.types.find((type) => type.startsWith("image/"));
        if (imageType) {
          const blob = await item.getType(imageType);
          const ext = imageType.split("/")[1] || "png";
          const file = new File(
            [blob],
            `pasted_moodboard_${Date.now()}.${ext}`,
            { type: imageType }
          );
          filesToUpload.push(file);
        }
      }

      if (filesToUpload.length === 0) {
        toast.info(
          "No image found in clipboard. Take a screenshot (Win+Shift+S) and press Ctrl+V to paste!"
        );
        return;
      }

      await uploadAssetFiles(filesToUpload);
    } catch (err: any) {
      console.warn("Clipboard read error:", err);
      toast.info("Could not read clipboard directly. Press Ctrl+V on this page to paste your image!");
    }
  };

  const handleFileInputChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    await uploadAssetFiles(Array.from(files));
    e.target.value = "";
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isDraggingFile) setIsDraggingFile(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingFile(false);
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingFile(false);

    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const droppedFiles = Array.from(e.dataTransfer.files).filter(
        (f) => f.type.startsWith("image/") || f.type.startsWith("video/")
      );
      if (droppedFiles.length === 0) {
        toast.error("Only image and video files are supported.");
        return;
      }
      await uploadAssetFiles(droppedFiles);
    }
  };

  const handleDeleteAttachment = async (attachmentId: number) => {
    if (!confirm("Are you sure you want to delete this attachment?")) return;

    try {
      await NpdTicketServices.deleteAttachment(attachmentId);
      toast.success("Attachment deleted");
      refetch();
      queryClient.invalidateQueries({ queryKey: ["npd-tickets"] });
    } catch (err: any) {
      toast.error(err.message || "Failed to delete attachment");
    }
  };

  // -------------------------------------------------------------
  // TASK ACTIONS
  // -------------------------------------------------------------

  const handleUploadTaskImages = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    setIsUploadingTaskImages(true);
    const toastId = toast.loading(`Uploading ${files.length} reference image(s)...`);
    try {
      const formData = new FormData();
      for (let i = 0; i < files.length; i++) {
        formData.append("files", files[i]);
      }
      const res = await NpdTicketServices.uploadTaskReferenceImage(ticketId, formData);
      const uploadedFiles = res?.files || (res?.url ? [{ url: res.url, name: "Reference Image" }] : []);
      setTaskForm((prev) => ({
        ...prev,
        reference_images: [...(prev.reference_images || []), ...uploadedFiles],
      }));
      toast.success(`Attached ${uploadedFiles.length} reference image(s)!`, { id: toastId });
    } catch (err: any) {
      toast.error(err.message || "Failed to upload reference image(s)", { id: toastId });
    } finally {
      setIsUploadingTaskImages(false);
      e.target.value = "";
    }
  };

  const handleQuickTaskImageUpload = async (taskId: number, files: FileList | null) => {
    if (!files || files.length === 0) return;
    const toastId = toast.loading(`Uploading ${files.length} reference image(s)...`);
    try {
      const formData = new FormData();
      for (let i = 0; i < files.length; i++) {
        formData.append("files", files[i]);
      }
      const res = await NpdTicketServices.uploadTaskReferenceImage(ticketId, formData);
      const uploadedFiles = res?.files || (res?.url ? [{ url: res.url, name: "Reference Image" }] : []);

      const currentTask = tasks.find((t: any) => t.id === taskId);
      const existing = currentTask?.reference_images || [];
      const updatedImages = [...existing, ...uploadedFiles];

      await NpdTicketServices.updateTask(taskId, { reference_images: updatedImages });
      toast.success("Reference images added to task!", { id: toastId });
      refetchTasks();
    } catch (err: any) {
      toast.error(err.message || "Failed to upload images to task", { id: toastId });
    }
  };

  const toggleLinkedSkuOnForm = (skuItem: TaskSkuSelection) => {
    setTaskForm((prev) => {
      const exists = prev.linked_skus.some((s) => s.sku === skuItem.sku);
      return {
        ...prev,
        linked_skus: exists
          ? prev.linked_skus.filter((s) => s.sku !== skuItem.sku)
          : [...prev.linked_skus, skuItem],
      };
    });
  };

  const renderLinkedSkusPicker = () => {
    const q = taskSkuSearch.trim().toLowerCase();
    const visibleOptions = ticketSkuOptions.filter((opt) => {
      if (!q) return true;
      return (
        opt.sku.toLowerCase().includes(q) ||
        (opt.name || "").toLowerCase().includes(q) ||
        (opt.type || "").toLowerCase().includes(q)
      );
    });

    return (
      <div className="bg-indigo-50/70 dark:bg-indigo-950/25 border border-indigo-200 dark:border-indigo-900 rounded-xl p-3 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <label className="text-xs font-bold text-indigo-900 dark:text-indigo-200 uppercase tracking-wider flex items-center gap-1.5">
            <Tag size={13} className="text-indigo-600" /> Linked SKUs (BOM / Packaging / RM / FG)
          </label>
          <span className="text-[10px] font-bold text-indigo-700 dark:text-indigo-300 bg-white dark:bg-gray-900 px-2 py-0.5 rounded-full border border-indigo-200 dark:border-indigo-800">
            {taskForm.linked_skus.length} selected
          </span>
        </div>

        {taskForm.linked_skus.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {taskForm.linked_skus.map((s) => (
              <span
                key={s.sku}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-bold bg-indigo-600 text-white shadow-2xs"
              >
                <span>{s.sku}</span>
                {s.name && (
                  <span className="opacity-85 font-normal max-w-[140px] truncate">• {s.name}</span>
                )}
                <button
                  type="button"
                  onClick={() => toggleLinkedSkuOnForm(s)}
                  className="ml-0.5 hover:text-rose-200 cursor-pointer"
                  title={`Remove ${s.sku}`}
                >
                  <XCircle size={12} />
                </button>
              </span>
            ))}
          </div>
        )}

        {ticketSkuOptions.length > 0 ? (
          <>
            <div className="relative">
              <Search size={12} className="absolute left-2.5 top-2.5 text-gray-400" />
              <input
                type="text"
                value={taskSkuSearch}
                onChange={(e) => setTaskSkuSearch(e.target.value)}
                placeholder="Filter ticket SKUs, BOM components, raw materials, packaging..."
                className="w-full bg-white dark:bg-gray-900 border border-indigo-200/80 dark:border-indigo-800 rounded-lg pl-7 pr-2.5 py-1.5 text-[11px] outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto pt-0.5">
              {visibleOptions.map((opt) => {
                const selected = taskForm.linked_skus.some((s) => s.sku === opt.sku);
                return (
                  <button
                    key={opt.sku}
                    type="button"
                    onClick={() => toggleLinkedSkuOnForm(opt)}
                    className={`px-2 py-1 rounded-lg text-[11px] font-semibold border transition-all text-left cursor-pointer ${
                      selected
                        ? "bg-indigo-600 text-white border-indigo-600 shadow-2xs"
                        : "bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-200 border-gray-200 dark:border-gray-700 hover:border-indigo-400"
                    }`}
                    title={opt.name || opt.sku}
                  >
                    <span className="font-black">{opt.sku}</span>
                    {opt.name && (
                      <span className={`ml-1 ${selected ? "text-indigo-100" : "text-gray-400"}`}>
                        — {opt.name.length > 26 ? `${opt.name.slice(0, 26)}…` : opt.name}
                      </span>
                    )}
                  </button>
                );
              })}
              {visibleOptions.length === 0 && (
                <span className="text-[11px] text-gray-400 italic">No matching SKUs in this ticket.</span>
              )}
            </div>
          </>
        ) : (
          <p className="text-[11px] text-indigo-700/80 dark:text-indigo-300/80">
            No SKUs linked to this ticket yet. Link SKUs in the Supply Chain Tracker below to select them here.
          </p>
        )}
      </div>
    );
  };

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSavingTask) return;
    if (!taskForm.task_details.trim() || !taskForm.owner_id || !taskForm.deadline) {
      return toast.error("Please fill in task details, owner, and deadline");
    }
    const chosenSyncId =
      taskForm.sync_to_template && taskForm.sync_template_id
        ? Number(taskForm.sync_template_id)
        : null;
    if (taskForm.sync_to_template && !chosenSyncId) {
      return toast.error("Please select which Template to add this task into");
    }

    setIsSavingTask(true);
    try {
      const res = await NpdTicketServices.createTask(ticketId, {
        task_details: taskForm.task_details,
        owner_id: Number(taskForm.owner_id),
        deadline: taskForm.deadline,
        task_type: taskForm.task_type || "General",
        channel: taskForm.channel && taskForm.channel !== "General" ? taskForm.channel : null,
        collection_part: taskForm.collection_part?.trim() || null,
        sync_to_template_id: chosenSyncId,
        linked_skus: taskForm.linked_skus || [],
        also_link_to_ticket_ids: taskForm.also_link_to_ticket_ids || [],
        sync_linked_status: taskForm.sync_linked_status,
        stage_order: Number(taskForm.stage_order) || tasks.length + 1,
        reference_images: taskForm.reference_images || [],
      });
      toast.success(res?.message || "NPD Task created and assigned successfully!");
      setIsCreateTaskOpen(false);
      setTaskSkuSearch("");
      setCrossTicketSearch("");
      setTaskForm({
        task_details: "",
        owner_id: "",
        designated_manager_id: "",
        deadline: "",
        revised_deadline: "",
        status: "Pending",
        task_type: "General",
        channel: "General",
        collection_part: ticket?.collection || "",
        sync_to_template: false,
        sync_template_id: "",
        stage_order: tasks.length + 2,
        reference_images: [],
        linked_skus: [],
        also_link_to_ticket_ids: [],
        sync_linked_status: false,
      });
      refetchTasks();
      if (chosenSyncId) {
        refetch();
        queryClient.invalidateQueries({ queryKey: ["npd-task-templates-published"] });
      }
    } catch (err: any) {
      toast.error(err.message || "Failed to create task");
    } finally {
      setIsSavingTask(false);
    }
  };

  const handleApplyTaskTemplate = async (payload: {
    template_id: number;
    selected_item_ids: string[];
    deadline_mode: "offset_from_today" | "offset_before_ticket" | "use_excel_dates";
    override_channel?: string | null;
    send_notifications: boolean;
  }) => {
    setIsApplyingTemplate(true);
    try {
      const res = await NpdTicketServices.applyTaskTemplate(ticketId, {
        ...payload,
        skip_duplicates: true,
      });
      toast.success(res?.message || "Tasks added from template!");
      setIsApplyTemplateOpen(false);
      refetchTasks();
      refetch();
    } catch (err: any) {
      toast.error(err?.message || "Failed to apply template");
    } finally {
      setIsApplyingTemplate(false);
    }
  };

  const handleExcelImportTasks = async (
    rows: ParsedExcelTaskRow[],
    templateOptions?: {
      saveMode: "none" | "existing" | "new";
      templateId?: number;
      newTemplateName?: string;
      newTemplateChannel?: string;
      newTemplateCollection?: string;
    }
  ) => {
    setIsExcelImporting(true);
    try {
      const res = await NpdTicketServices.bulkCreateTasks(ticketId, {
        tasks: rows.map((r, idx) => ({
          task_details: r.task_details,
          task_type: r.task_type,
          owner_id: Number(r.owner_id || ticket?.owner_id),
          deadline: r.deadline,
          days_offset: r.days_offset,
          channel: r.channel && r.channel !== "General" ? r.channel : null,
          collection_part: r.collection_part || null,
          stage_order: tasks.length + idx + 1,
        })),
        also_save_to_template_id:
          templateOptions?.saveMode === "existing" ? templateOptions.templateId || null : null,
        create_new_template_name:
          templateOptions?.saveMode === "new" ? templateOptions.newTemplateName || null : null,
        new_template_channel: templateOptions?.newTemplateChannel || "General",
        new_template_collection: templateOptions?.newTemplateCollection || ticket?.collection || null,
      });
      toast.success(res?.message || "Tasks imported from Excel!");
      setIsExcelImportOpen(false);
      refetchTasks();
      refetch();
      queryClient.invalidateQueries({ queryKey: ["npd-task-templates-published"] });
      queryClient.invalidateQueries({ queryKey: ["npd-task-templates-all"] });
    } catch (err: any) {
      toast.error(err?.message || "Failed to import Excel tasks");
    } finally {
      setIsExcelImporting(false);
    }
  };

  const handleConfirmPushToTemplate = async () => {
    if (!pushToTemplateTask || !pushTargetTemplateId) return;
    setIsPushingToTemplate(true);
    try {
      const res = await NpdTicketServices.addTaskToTemplate(pushToTemplateTask.id, {
        template_id: Number(pushTargetTemplateId),
      });
      toast.success(res?.message || "Task enabled in template!");
      setPushToTemplateTask(null);
      setPushTargetTemplateId("");
      refetchTasks();
      refetch();
      queryClient.invalidateQueries({ queryKey: ["npd-task-templates-published"] });
      queryClient.invalidateQueries({ queryKey: ["npd-task-templates-all"] });
    } catch (err: any) {
      toast.error(err?.message || "Failed to add task to template");
    } finally {
      setIsPushingToTemplate(false);
    }
  };

  const handleOpenEditTask = (tk: any) => {
    setSelectedTask(tk);
    setTaskSkuSearch("");
    setTaskForm({
      task_details: tk.task_details,
      owner_id: String(tk.owner_id),
      designated_manager_id: tk.designated_manager_id ? String(tk.designated_manager_id) : "",
      deadline: tk.deadline || "",
      revised_deadline: tk.revised_deadline || "",
      status: tk.status,
      task_type: tk.task_type || "General",
      channel: tk.channel || "General",
      collection_part: tk.collection_part || "",
      sync_to_template: false,
      sync_template_id: "",
      stage_order: tk.stage_order || 1,
      reference_images: tk.reference_images || [],
      linked_skus: Array.isArray(tk.linked_skus) ? tk.linked_skus : [],
      also_link_to_ticket_ids: [],
      sync_linked_status: Boolean(tk.sync_linked_status),
    });
    setIsEditTaskOpen(true);
  };

  const handleSaveEditTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTask || isSavingTask) return;

    setIsSavingTask(true);
    try {
      await NpdTicketServices.updateTask(selectedTask.id, {
        task_details: taskForm.task_details,
        owner_id: Number(taskForm.owner_id),
        deadline: taskForm.deadline,
        revised_deadline: taskForm.revised_deadline || undefined,
        status: taskForm.status,
        task_type: taskForm.task_type || "General",
        channel: taskForm.channel && taskForm.channel !== "General" ? taskForm.channel : null,
        collection_part: taskForm.collection_part?.trim() || null,
        stage_order: Number(taskForm.stage_order),
        reference_images: taskForm.reference_images || [],
        linked_skus: taskForm.linked_skus || [],
        sync_linked_status: taskForm.sync_linked_status,
      });
      toast.success("Task updated successfully!");
      setIsEditTaskOpen(false);
      refetchTasks();
    } catch (err: any) {
      toast.error(err.message || "Failed to update task");
    } finally {
      setIsSavingTask(false);
    }
  };

  const handleQuickStatusChange = async (taskId: number, newStatus: string) => {
    try {
      await NpdTicketServices.updateTask(taskId, { status: newStatus });
      toast.success(`Task status changed to ${newStatus}`);
      refetchTasks();
    } catch (err: any) {
      toast.error(err.message || "Failed to update status");
    }
  };

  const handleDeleteTask = async (taskId: number) => {
    if (!confirm("Are you sure you want to delete this task?")) return;
    try {
      await NpdTicketServices.deleteTask(taskId);
      toast.success("Task removed");
      refetchTasks();
    } catch (err: any) {
      toast.error(err.message || "Failed to delete task");
    }
  };

  const handleEscalateTask = async (taskId: number) => {
    if (!confirm("Escalate this task to the designated manager and notify the owner?")) return;
    const toastId = toast.loading("Escalating task to management...");
    try {
      await NpdTicketServices.escalateTask(taskId);
      toast.success("Task escalated successfully! Alerts dispatched.", { id: toastId });
      refetchTasks();
    } catch (err: any) {
      toast.error(err.message || "Failed to escalate task", { id: toastId });
    }
  };

  const handlePrefillMilestones = async () => {
    if (tasks.length > 0 && !confirm("Add standard NPD milestones assigned to department owners? (Creative: Sanket, Procurement: Bhavin, Production: Kusum, Marketing: Aarti)")) return;
    try {
      await NpdTicketServices.prefillStandardTasks(ticketId);
      toast.success("Standard milestones added & assigned to department owners!");
      refetchTasks();
    } catch (err: any) {
      toast.error(err.message || "Failed to add standard milestones");
    }
  };

  const handleOpenRemarks = (tk: any) => {
    setSelectedTask(tk);
    setNewRemarkText("");
    setIsRemarksOpen(true);
  };

  const handleAddRemark = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTask || !newRemarkText.trim()) return;

    setIsSubmittingRemark(true);
    try {
      await NpdTicketServices.addTaskRemark(selectedTask.id, newRemarkText.trim());
      toast.success("Remark added!");
      setNewRemarkText("");
      refetchTasks();
      // Update selectedTask remarks locally
      const updatedTasks = await NpdTicketServices.getTasks(ticketId);
      const curr = updatedTasks.find((t: any) => t.id === selectedTask.id);
      if (curr) setSelectedTask(curr);
    } catch (err: any) {
      toast.error(err.message || "Failed to add remark");
    } finally {
      setIsSubmittingRemark(false);
    }
  };



  // Stage Calculation
  const isStage1Complete = ticket.approved_by || ticket.status !== "Pending Approval";
  const isStage2Complete = ticket.moodboard_approved_by_email || ticket.status === "In-Progress" || ticket.status === "Completed";

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-black transition-colors duration-300 pb-20">
      <div className="max-w-[1500px] mx-auto p-4 md:p-8 lg:p-10 space-y-6">
        {/* Navigation & Header */}
        <div className="flex items-center justify-between">
          <button
            onClick={() => router.push("/project-house/npd-tickets")}
            className="flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-900 dark:hover:text-white transition-colors"
          >
            <ArrowLeft size={16} /> Back to NPD Tickets
          </button>

          {(isOwner || isAdmin) && !isEditMode && (
            <button
              onClick={startEditing}
              className="flex items-center gap-2 px-4 py-2 border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 rounded-xl hover:bg-gray-100 dark:hover:bg-gray-800 text-sm font-bold transition-all shadow-sm"
            >
              <Edit2 size={15} /> Edit Ticket Details
            </button>
          )}
        </div>

        {/* Top Info Banner */}
        <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 p-6 rounded-2xl shadow-sm transition-colors flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[10px] font-black uppercase text-blue-600 dark:text-blue-400 tracking-widest bg-blue-50 dark:bg-blue-950/40 px-2.5 py-0.5 rounded-md border border-blue-200 dark:border-blue-900">
                NPD Ticket #{ticket.id}
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-[11px] font-bold bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
                <Sparkles size={11} className="text-indigo-500" />
                {ticket.collection || "Winter collection 2026-27"}
              </span>
              <span className="text-xs text-gray-400 font-semibold">&bull; Due: {formatDateGlobal(ticket.deadline)}</span>
            </div>
            <h1 className="text-2xl font-black text-gray-900 dark:text-white mt-1.5">{ticket.project_name}</h1>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
              Raised by <span className="font-bold text-gray-700 dark:text-gray-300">{ticket.owner_name}</span> ({ticket.owner_email})
            </p>
          </div>

          <div className="flex items-center gap-3">
            <span className="text-xs text-gray-400 font-bold uppercase">Workflow Status:</span>
            <span
              className={`px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider border ${
                ticket.status === "Pending Approval"
                  ? "bg-amber-50 border-amber-200 text-amber-700 dark:bg-amber-950/30 dark:border-amber-900"
                  : ticket.status === "Raised"
                  ? "bg-blue-50 border-blue-200 text-blue-700 dark:bg-blue-950/30 dark:border-blue-900"
                  : ticket.status === "In-Progress"
                  ? "bg-purple-50 border-purple-200 text-purple-700 dark:bg-purple-950/30 dark:border-purple-900"
                  : ticket.status === "Completed"
                  ? "bg-emerald-50 border-emerald-200 text-emerald-700 dark:bg-emerald-950/30 dark:border-emerald-900"
                  : "bg-rose-50 border-rose-200 text-rose-700 dark:bg-rose-950/30 dark:border-rose-900"
              }`}
            >
              {ticket.status}
            </span>
          </div>
        </div>

        {/* ── STAGE STEPPER BAR ── */}
        <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 p-5 rounded-2xl shadow-sm">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* Stage 1 */}
            <div
              className={`p-4 rounded-xl border flex items-center gap-3 transition-all ${
                isStage1Complete
                  ? "bg-emerald-50/50 border-emerald-200 dark:bg-emerald-950/20 dark:border-emerald-900 text-emerald-800 dark:text-emerald-300"
                  : "bg-amber-50/50 border-amber-200 dark:bg-amber-950/20 dark:border-amber-900 text-amber-800 dark:text-amber-300"
              }`}
            >
              <div
                className={`w-9 h-9 rounded-full flex items-center justify-center font-bold text-sm ${
                  isStage1Complete ? "bg-emerald-600 text-white" : "bg-amber-600 text-white"
                }`}
              >
                {isStage1Complete ? <CheckCircle size={18} /> : "1"}
              </div>
              <div>
                <p className="text-xs font-black uppercase tracking-wider">Stage 1: Ticket Approval</p>
                <p className="text-[11px] opacity-80">
                  {ticket.approved_by ? "Approved by Leadership" : "Awaiting Approver Review"}
                </p>
              </div>
            </div>

            {/* Stage 2 */}
            <div
              className={`p-4 rounded-xl border flex items-center gap-3 transition-all ${
                isStage2Complete
                  ? "bg-emerald-50/50 border-emerald-200 dark:bg-emerald-950/20 dark:border-emerald-900 text-emerald-800 dark:text-emerald-300"
                  : ticket.status === "Raised"
                  ? "bg-blue-50/50 border-blue-200 dark:bg-blue-950/20 dark:border-blue-900 text-blue-800 dark:text-blue-300"
                  : "bg-gray-50 border-gray-200 dark:bg-gray-800/40 dark:border-gray-800 text-gray-400"
              }`}
            >
              <div
                className={`w-9 h-9 rounded-full flex items-center justify-center font-bold text-sm ${
                  isStage2Complete
                    ? "bg-emerald-600 text-white"
                    : ticket.status === "Raised"
                    ? "bg-blue-600 text-white"
                    : "bg-gray-200 dark:bg-gray-700 text-gray-500"
                }`}
              >
                {isStage2Complete ? <CheckCircle size={18} /> : "2"}
              </div>
              <div>
                <p className="text-xs font-black uppercase tracking-wider">Stage 2: Moodboard & Creative Brief</p>
                <p className="text-[11px] opacity-80">
                  {isStage2Complete
                    ? "Moodboard & Brief Approved"
                    : ticket.status === "Raised"
                    ? "Upload Assets, Fill Brief & Await Approval"
                    : "Pending Stage 1"}
                </p>
              </div>
            </div>

            {/* Stage 3 */}
            <div
              className={`p-4 rounded-xl border flex items-center gap-3 transition-all ${
                isStage2Complete
                  ? "bg-purple-50/50 border-purple-200 dark:bg-purple-950/20 dark:border-purple-900 text-purple-800 dark:text-purple-300 shadow-sm"
                  : "bg-gray-50 border-gray-200 dark:bg-gray-800/40 dark:border-gray-800 text-gray-400"
              }`}
            >
              <div
                className={`w-9 h-9 rounded-full flex items-center justify-center font-bold text-sm ${
                  isStage2Complete ? "bg-purple-600 text-white" : "bg-gray-200 dark:bg-gray-700 text-gray-500"
                }`}
              >
                3
              </div>
              <div>
                <p className="text-xs font-black uppercase tracking-wider">Stage 3: Task Execution & SKUs</p>
                <p className="text-[11px] opacity-80">
                  {isStage2Complete ? "Track Progress & Generate SKUs" : "Locked until Stage 2 Approval"}
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* ── APPROVAL ACTION BANNERS ── */}
        {ticket.status === "Pending Approval" && isApprover && (
          <div className="bg-amber-50/80 dark:bg-amber-950/20 border-2 border-dashed border-amber-300 dark:border-amber-800 p-6 rounded-2xl shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <h3 className="font-extrabold text-amber-900 dark:text-amber-300 text-base flex items-center gap-2">
                <AlertTriangle size={18} className="text-amber-600" /> Action Required: Ticket Approval (Stage 1)
              </h3>
              <p className="text-xs text-amber-700 dark:text-amber-400 mt-1">
                You are listed as an authorized approver ({user?.email}). Please review and approve or reject this ticket.
              </p>
            </div>
            <div className="flex items-center gap-3">
              <button
                onClick={handleReject}
                disabled={isActionLoading}
                className="flex items-center gap-2 bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white px-5 py-2.5 rounded-xl font-bold transition-all shadow-md shadow-rose-500/20 active:scale-95"
              >
                <XCircle size={16} /> Reject Ticket
              </button>
              <button
                onClick={handleApprove}
                disabled={isActionLoading}
                className="flex items-center gap-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white px-5 py-2.5 rounded-xl font-bold transition-all shadow-md shadow-emerald-500/20 active:scale-95"
              >
                <CheckCircle size={16} /> Approve Ticket
              </button>
            </div>
          </div>
        )}

        {ticket.status === "Raised" && isApprover && (
          <div className="bg-gradient-to-r from-blue-50/90 to-purple-50/90 dark:from-blue-950/30 dark:to-purple-950/30 border-2 border-dashed border-blue-300 dark:border-blue-800 p-6 rounded-2xl shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Sparkles size={18} className="text-blue-600 dark:text-blue-400" />
                <h3 className="font-extrabold text-blue-900 dark:text-blue-300 text-base">
                  Action Required: Stage 2 Review & Signoff (Moodboard & Creative Brief)
                </h3>
              </div>
              <p className="text-xs text-blue-700 dark:text-blue-400">
                Review the moodboard design assets and the 12-section creative brief below. Approving transitions this ticket to Stage 3 (In-Progress).
              </p>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-[11px] font-bold bg-white/90 dark:bg-gray-900/90 border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 shadow-xs">
                  <ImageIcon size={13} /> {ticket.attachments?.length || 0} Moodboard Asset{ticket.attachments?.length === 1 ? "" : "s"}
                </span>
                <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-[11px] font-bold border shadow-xs ${
                  existingBrief
                    ? "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300"
                    : "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300"
                }`}>
                  <FileText size={13} /> {existingBrief ? `Creative Brief: ${existingBrief.status || "Saved"}` : "Creative Brief: Pending Fill"}
                </span>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <button
                onClick={handleRejectMoodboard}
                disabled={isActionLoading}
                className="flex items-center gap-2 bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white px-5 py-2.5 rounded-xl font-bold transition-all shadow-md shadow-rose-500/20 active:scale-95 text-xs"
              >
                <XCircle size={16} /> Reject Stage 2
              </button>
              <button
                onClick={handleApproveMoodboard}
                disabled={isActionLoading}
                className="flex items-center gap-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white px-5 py-2.5 rounded-xl font-bold transition-all shadow-md shadow-emerald-500/20 active:scale-95 text-xs"
              >
                <CheckCircle size={16} /> Approve Stage 2
              </button>
            </div>
          </div>
        )}

        {/* ── UNIFIED NPD WORKSPACE (TABS: MOODBOARD & BRIEF, TASKS, COSTING & SKUS, MARGIN CALCULATOR) ── */}
        <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 p-6 rounded-2xl shadow-sm space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-gray-100 dark:border-gray-800 pb-4">
            {/* Primary Workspace Navigation Tabs */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setActiveTab("moodboard")}
                className={`px-4 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider transition-all flex items-center gap-2 ${
                  activeTab === "moodboard"
                    ? "bg-purple-600 text-white shadow-md shadow-purple-500/30"
                    : "bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:bg-gray-200"
                }`}
              >
                <Palette size={15} /> Moodboard & Creative Brief
                <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-bold ${
                  activeTab === "moodboard" ? "bg-white/20 text-white" : "bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-300"
                }`}>
                  {ticket.attachments?.length || 0}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab("tasks")}
                className={`px-4 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider transition-all flex items-center gap-2 ${
                  activeTab === "tasks"
                    ? "bg-purple-600 text-white shadow-md shadow-purple-500/30"
                    : "bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:bg-gray-200"
                }`}
              >
                <Clock size={15} /> Task Tracker
                <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-bold ${
                  activeTab === "tasks" ? "bg-white/20 text-white" : "bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-300"
                }`}>
                  {tasks.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab("costing")}
                className={`px-4 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider transition-all flex items-center gap-2 ${
                  activeTab === "costing"
                    ? "bg-purple-600 text-white shadow-md shadow-purple-500/30"
                    : "bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:bg-gray-200"
                }`}
              >
                <Calculator size={15} /> 💰 Costing, BOM & SKUs
                <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-bold ${
                  activeTab === "costing" ? "bg-white/20 text-white" : "bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-300"
                }`}>
                  {linkedProducts.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab("margin")}
                className={`px-4 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider transition-all flex items-center gap-2 ${
                  activeTab === "margin"
                    ? "bg-purple-600 text-white shadow-md shadow-purple-500/30"
                    : "bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:bg-gray-200"
                }`}
              >
                <Percent size={15} /> 📊 Margin Calculator (CM)
              </button>
            </div>

            {/* Right side contextual action buttons per tab */}
            <div className="flex items-center gap-2 flex-wrap">
              {activeTab === "tasks" && (
                <>
                  {isDevOrAdmin && (
                    <button
                      type="button"
                      onClick={() => setIsReminderDialogOpen(true)}
                      className="flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white px-3.5 py-2 rounded-xl text-xs font-bold shadow-md shadow-indigo-500/20 active:scale-95 transition-all"
                      title="Send email reminder to owners with pending tasks (Dev & Admin only)"
                    >
                      <Mail size={14} /> Send Status Reminder
                      {pendingTasks.length > 0 && (
                        <span className="bg-white/25 text-white text-[10px] px-1.5 py-0.5 rounded-full font-black">
                          {ownersWithPendingTasks.length}
                        </span>
                      )}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setIsApplyTemplateOpen(true)}
                    className="px-3.5 py-2 border border-purple-200 dark:border-purple-800 bg-purple-50 dark:bg-purple-950/30 text-purple-700 dark:text-purple-300 rounded-xl text-xs font-bold hover:bg-purple-100 dark:hover:bg-purple-900/40 transition-all flex items-center gap-1.5 active:scale-95 shadow-xs"
                    title="Apply channel or collection NPD task templates"
                  >
                    <Layers size={14} className="text-purple-600 dark:text-purple-400" />
                    <span>Apply Template</span>
                    {appliedTemplateIds.length > 0 && (
                      <span className="px-1.5 py-0.2 bg-purple-600 text-white rounded-full text-[10px]">
                        {appliedTemplateIds.length}
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsExcelImportOpen(true)}
                    className="px-3.5 py-2 border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 rounded-xl text-xs font-bold hover:bg-emerald-100 dark:hover:bg-emerald-900/40 transition-all flex items-center gap-1.5 active:scale-95 shadow-xs"
                    title="Bulk upload tasks from Excel / CSV"
                  >
                    <FileSpreadsheet size={14} className="text-emerald-600 dark:text-emerald-400" /> Upload Excel
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsLinkFromTicketOpen(true)}
                    className="px-3.5 py-2 border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/30 text-indigo-700 dark:text-indigo-300 rounded-xl text-xs font-bold hover:bg-indigo-100 dark:hover:bg-indigo-900/40 transition-all flex items-center gap-1.5 active:scale-95 shadow-xs"
                    title="Select and link existing task(s) from another NPD Ticket"
                  >
                    <Link2 size={14} className="text-indigo-600 dark:text-indigo-400" /> Link from Ticket
                  </button>
                  <button
                    type="button"
                    onClick={handlePrefillMilestones}
                    className="px-3 py-2 border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 text-gray-700 dark:text-gray-300 rounded-xl text-xs font-bold hover:bg-gray-100 dark:hover:bg-gray-700 transition-all flex items-center gap-1.5 active:scale-95 shadow-xs"
                    title="Add 9 Standard NPD milestone tasks assigned by department"
                  >
                    <Sparkles size={13} className="text-purple-500" /> 9 Core Tasks
                  </button>
                  <button
                    onClick={() => {
                      const defaultSyncTpl =
                        appliedTemplateIds.length > 0 ? String(appliedTemplateIds[0]) : "";
                      setTaskSkuSearch("");
                      setCrossTicketSearch("");
                      setTaskForm({
                        task_details: "",
                        owner_id: String(ticket.owner_id),
                        designated_manager_id: "",
                        deadline: ticket.deadline || "",
                        revised_deadline: "",
                        status: "Pending",
                        task_type: "General",
                        channel: "General",
                        collection_part: ticket.collection || "",
                        sync_to_template: false,
                        sync_template_id: defaultSyncTpl,
                        stage_order: tasks.length + 1,
                        reference_images: [],
                        linked_skus: [],
                        also_link_to_ticket_ids: [],
                        sync_linked_status: false,
                      });
                      setIsCreateTaskOpen(true);
                    }}
                    className="flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-xl text-xs font-bold shadow-md shadow-blue-500/20 active:scale-95 transition-all"
                  >
                    <Plus size={15} /> Add Task
                  </button>
                </>
              )}

              {activeTab === "moodboard" && (
                <div className="flex items-center gap-2">
                  <div className="flex items-center bg-gray-100 dark:bg-gray-800 p-1 rounded-xl">
                    <button
                      type="button"
                      onClick={() => setStage2Tab("moodboard")}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${
                        stage2Tab === "moodboard"
                          ? "bg-white dark:bg-gray-700 text-purple-700 dark:text-purple-300 shadow-xs"
                          : "text-gray-600 dark:text-gray-400 hover:text-gray-900"
                      }`}
                    >
                      <Palette size={13} /> Moodboard Assets ({ticket.attachments?.length || 0})
                    </button>
                    <button
                      type="button"
                      onClick={() => setStage2Tab("brief")}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${
                        stage2Tab === "brief"
                          ? "bg-white dark:bg-gray-700 text-purple-700 dark:text-purple-300 shadow-xs"
                          : "text-gray-600 dark:text-gray-400 hover:text-gray-900"
                      }`}
                    >
                      <FileEdit size={13} /> 12-Section Brief {existingBrief ? `(${existingBrief.status || "Saved"})` : "(Draft)"}
                    </button>
                  </div>
                  <button
                    onClick={() => router.push(`/project-house/npd-tickets/${ticketId}/create-brief`)}
                    className="flex items-center gap-1.5 bg-purple-600 hover:bg-purple-700 text-white px-3.5 py-2 rounded-xl text-xs font-bold shadow-md shadow-purple-500/20 active:scale-95 transition-all"
                  >
                    <FileEdit size={14} /> {existingBrief ? "Edit Brief" : "Fill Brief"}
                  </button>
                </div>
              )}

              {activeTab === "costing" && (
                <button
                  type="button"
                  onClick={() => router.push(`/product-master/product-type?npd_ticket_id=${ticket.id}`)}
                  className="flex items-center gap-1.5 bg-purple-600 hover:bg-purple-700 text-white px-3.5 py-2 rounded-xl text-xs font-bold shadow-md shadow-purple-500/20 active:scale-95 transition-all"
                >
                  <Plus size={14} /> Create SKU in Product Master
                </button>
              )}
            </div>
          </div>

          {/* TAB 1: MOODBOARD & CREATIVE BRIEF */}
          {activeTab === "moodboard" && (
            <div className="space-y-6">

          {/* TAB 1: MOODBOARD ASSETS & COPY-PASTE */}
          {stage2Tab === "moodboard" && (
            <div className="space-y-6">
              {/* Upload & Action Toolbar */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-gray-50/70 dark:bg-gray-950/30 p-4 rounded-xl border border-gray-150 dark:border-gray-800">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-extrabold text-gray-700 dark:text-gray-300">
                    {ticket.attachments?.length || 0} Assets Uploaded
                  </span>
                  <span className="text-gray-300 dark:text-gray-700">&bull;</span>
                  <span className="text-[11px] text-gray-500 flex items-center gap-1">
                    <Sparkles size={12} className="text-indigo-500" />
                    Tip: Press <kbd className="px-1.5 py-0.5 rounded bg-gray-200 dark:bg-gray-800 text-[10px] font-mono font-bold">Ctrl + V</kbd> anywhere to paste
                  </span>
                </div>

                {(isOwner || isAdmin) && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handlePasteFromClipboard}
                      disabled={isUploading}
                      className="flex items-center gap-1.5 bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-700 hover:to-purple-700 text-white px-4 py-2 rounded-xl text-xs font-bold shadow-md shadow-indigo-500/20 active:scale-95 transition-all"
                      title="Paste image directly from clipboard (Ctrl+V)"
                    >
                      <Clipboard size={14} /> Paste from Clipboard (Ctrl+V)
                    </button>

                    <label className="flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-xl text-xs font-bold shadow-md shadow-blue-500/20 active:scale-95 transition-all cursor-pointer">
                      <Upload size={14} /> Upload Files
                      <input
                        type="file"
                        multiple
                        accept="image/*,video/*"
                        onChange={handleFileInputChange}
                        disabled={isUploading}
                        className="hidden"
                      />
                    </label>
                  </div>
                )}
              </div>

              {/* Drag & Drop Zone */}
              {(isOwner || isAdmin) && (
                <div
                  onDragOver={handleDragOver}
                  onDragLeave={handleDragLeave}
                  onDrop={handleDrop}
                  className={`border-2 border-dashed rounded-2xl p-6 text-center transition-all ${
                    isDraggingFile
                      ? "border-blue-500 bg-blue-50/80 dark:bg-blue-950/40 scale-[1.01]"
                      : "border-gray-200 dark:border-gray-800 bg-gray-50/30 dark:bg-gray-950/20 hover:border-blue-300 dark:hover:border-blue-700"
                  }`}
                >
                  <div className="flex flex-col items-center justify-center gap-2">
                    <div className="w-12 h-12 rounded-2xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center">
                      <ImageIcon size={22} />
                    </div>
                    <div>
                      <p className="text-sm font-bold text-gray-800 dark:text-gray-200">
                        Drag & drop design assets here or press <kbd className="px-2 py-0.5 rounded bg-gray-200 dark:bg-gray-700 text-xs font-mono">Ctrl + V</kbd> to paste
                      </p>
                      <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                        Take a screenshot (Win + Shift + S), copy any image from Pinterest or Figma, and paste directly!
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* Attachments Gallery Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                {ticket.attachments && ticket.attachments.length > 0 ? (
                  ticket.attachments.map((attachment: any) => {
                    const isVideo = !!attachment.video_url;
                    const fileUrl = attachment.video_url || attachment.image_url;

                    return (
                      <div
                        key={attachment.id}
                        className="group relative border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950 rounded-2xl overflow-hidden shadow-sm hover:shadow-md transition-all flex flex-col h-64"
                      >
                        <div
                          onClick={() =>
                            setPreviewMedia({
                              url: fileUrl,
                              name: attachment.image_name,
                              isVideo,
                            })
                          }
                          className="flex-1 bg-gray-150 dark:bg-gray-900 flex items-center justify-center relative overflow-hidden group cursor-pointer"
                        >
                          {isVideo ? (
                            <video src={fileUrl} className="w-full h-full object-cover" />
                          ) : (
                            <img
                              src={fileUrl}
                              alt={attachment.image_name}
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                            />
                          )}

                          <div className="absolute top-2 left-2 bg-black/60 text-white rounded-lg px-2 py-1 text-[9px] uppercase tracking-wide font-black">
                            {isVideo ? "Video" : "Image"}
                          </div>

                          {/* View Overlay */}
                          <div className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
                            <span className="p-2 rounded-xl bg-black/60 text-white hover:bg-black/80 transition-all flex items-center gap-1 text-xs font-bold">
                              <Eye size={15} /> Preview
                            </span>
                          </div>

                          {(isOwner || isAdmin) && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDeleteAttachment(attachment.id);
                              }}
                              className="absolute top-2 right-2 p-2 bg-red-600 hover:bg-red-700 text-white rounded-xl shadow-lg opacity-0 group-hover:opacity-100 transition-opacity z-10"
                              title="Delete attachment"
                            >
                              <Trash2 size={14} />
                            </button>
                          )}
                        </div>

                        <div className="p-3 bg-white dark:bg-gray-900 border-t border-gray-100 dark:border-gray-800">
                          <p className="text-xs font-bold text-gray-800 dark:text-gray-200 truncate" title={attachment.image_name}>
                            {attachment.image_name}
                          </p>
                          <div className="flex justify-between items-center mt-1 text-[10px] text-gray-400">
                            <span className="truncate max-w-[120px]">{attachment.uploaded_by_email?.split("@")[0]}</span>
                            <span>{formatDateGlobal(attachment.uploaded_at)}</span>
                          </div>
                        </div>
                      </div>
                    );
                  })
                ) : (
                  <div className="col-span-full py-12 flex flex-col items-center justify-center opacity-40">
                    <div className="p-6 bg-gray-100 dark:bg-gray-800 rounded-3xl mb-3">
                      <ImageIcon size={36} className="text-gray-400" />
                    </div>
                    <p className="text-xs font-black uppercase tracking-wider text-gray-500">No Moodboard Assets Uploaded</p>
                    <p className="text-xs text-gray-400 mt-1">Press Ctrl+V to paste or click "Upload Files" above</p>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: CREATIVE BRIEF (12 SECTIONS) */}
          {stage2Tab === "brief" && (
            <div className="space-y-6">
              <div className="border border-purple-200 dark:border-purple-900 bg-purple-50/40 dark:bg-purple-950/20 p-6 rounded-2xl flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-extrabold text-purple-900 dark:text-purple-300 text-base">
                      12-Section Content & Creative Brief
                    </h3>
                    <span className={`px-2.5 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider border ${
                      existingBrief?.status === "Submitted"
                        ? "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300"
                        : existingBrief
                        ? "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300"
                        : "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300"
                    }`}>
                      {existingBrief ? existingBrief.status || "Saved" : "Not Started"}
                    </span>
                  </div>
                  <p className="text-xs text-purple-700 dark:text-purple-400 mt-1">
                    {existingBrief
                      ? "The creative brief is ready for leadership review. Approvers review this alongside moodboard assets before Stage 2 approval."
                      : "No brief submitted yet. Fill out the 12-section creative brief so leadership can review and approve before moving to Stage 3."}
                  </p>
                </div>
                <button
                  onClick={() => router.push(`/project-house/npd-tickets/${ticketId}/create-brief`)}
                  className="flex items-center gap-2 bg-purple-600 hover:bg-purple-700 text-white px-5 py-2.5 rounded-xl font-bold text-xs shadow-lg shadow-purple-500/25 active:scale-95 transition-all whitespace-nowrap"
                >
                  <FileEdit size={16} /> {existingBrief ? "Edit 12-Section Brief Form" : "Fill Creative Brief Form"}
                </button>
              </div>

              {existingBrief ? (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
                  {/* Card 1: Product & Deliverables */}
                  <div className="p-5 rounded-2xl border border-gray-200 dark:border-gray-800 bg-gray-50/60 dark:bg-gray-900/50 space-y-3">
                    <span className="font-bold text-purple-600 dark:text-purple-400 uppercase text-[10px] tracking-wider block">
                      1. Product & Deliverables
                    </span>
                    <div>
                      <p className="font-extrabold text-sm text-gray-900 dark:text-white">
                        {existingBrief.product_name || ticket.project_name}
                      </p>
                      <p className="text-gray-500 text-[11px] mt-0.5">
                        SKU: <span className="font-mono font-bold text-gray-700 dark:text-gray-300">{existingBrief.sku_code || "-"}</span> &bull; Category: {existingBrief.category || "-"}
                      </p>
                      {existingBrief.variant && (
                        <p className="text-gray-500 text-[11px]">Variant: {existingBrief.variant} &bull; MRP: {existingBrief.mrp_size || "-"}</p>
                      )}
                    </div>
                    {Array.isArray(existingBrief.deliverable_type) && existingBrief.deliverable_type.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {existingBrief.deliverable_type.map((d: string) => (
                          <span key={d} className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-300">
                            {d}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Card 2: Objective & Target Audience */}
                  <div className="p-5 rounded-2xl border border-gray-200 dark:border-gray-800 bg-gray-50/60 dark:bg-gray-900/50 space-y-3">
                    <span className="font-bold text-purple-600 dark:text-purple-400 uppercase text-[10px] tracking-wider block">
                      2. Objective & Audience
                    </span>
                    <div>
                      <span className="text-[10px] uppercase font-bold text-gray-400">Campaign Objective</span>
                      <p className="font-bold text-gray-900 dark:text-white mt-0.5">
                        {existingBrief.objective_type || "N/A"}
                      </p>
                      {existingBrief.objective_detail && (
                        <p className="text-gray-600 dark:text-gray-300 text-[11px] mt-0.5">{existingBrief.objective_detail}</p>
                      )}
                    </div>
                    <div>
                      <span className="text-[10px] uppercase font-bold text-gray-400">Target Audience</span>
                      <p className="text-gray-800 dark:text-gray-200 text-xs mt-0.5 font-semibold">
                        {existingBrief.target_audience || "N/A"}
                      </p>
                      {existingBrief.audience_insights && (
                        <p className="text-gray-500 text-[11px] mt-0.5 italic">{existingBrief.audience_insights}</p>
                      )}
                    </div>
                  </div>

                  {/* Card 3: Key Features & Mandatory Info */}
                  <div className="p-5 rounded-2xl border border-gray-200 dark:border-gray-800 bg-gray-50/60 dark:bg-gray-900/50 space-y-3">
                    <span className="font-bold text-purple-600 dark:text-purple-400 uppercase text-[10px] tracking-wider block">
                      3. Features & USPs
                    </span>
                    <div>
                      <span className="text-[10px] uppercase font-bold text-gray-400">Features / USPs</span>
                      <p className="text-gray-800 dark:text-gray-200 text-xs mt-0.5 font-medium whitespace-pre-wrap">
                        {existingBrief.features_usp || "No specific USPs specified"}
                      </p>
                    </div>
                    {existingBrief.mandatory_info && (
                      <div>
                        <span className="text-[10px] uppercase font-bold text-gray-400">Mandatory Disclaimers / Info</span>
                        <p className="text-gray-600 dark:text-gray-300 text-[11px] mt-0.5 whitespace-pre-wrap">
                          {existingBrief.mandatory_info}
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Card 4: Design Direction & References */}
                  <div className="p-5 rounded-2xl border border-gray-200 dark:border-gray-800 bg-gray-50/60 dark:bg-gray-900/50 space-y-3">
                    <span className="font-bold text-purple-600 dark:text-purple-400 uppercase text-[10px] tracking-wider block">
                      4. Design Direction
                    </span>
                    <div className="grid grid-cols-2 gap-2 text-[11px]">
                      <div>
                        <span className="text-[10px] uppercase font-bold text-gray-400">Design Type</span>
                        <p className="font-bold text-gray-800 dark:text-gray-200 mt-0.5">{existingBrief.design_type || "-"}</p>
                      </div>
                      <div>
                        <span className="text-[10px] uppercase font-bold text-gray-400">Packaging Type</span>
                        <p className="font-bold text-gray-800 dark:text-gray-200 mt-0.5">{existingBrief.packaging_type || "-"}</p>
                      </div>
                    </div>
                    {existingBrief.design_direction && (
                      <div>
                        <span className="text-[10px] uppercase font-bold text-gray-400">Creative Notes</span>
                        <p className="text-gray-700 dark:text-gray-300 text-[11px] mt-0.5">{existingBrief.design_direction}</p>
                      </div>
                    )}
                    {existingBrief.reference_links && (
                      <div>
                        <span className="text-[10px] uppercase font-bold text-gray-400">Reference Links</span>
                        <p className="text-blue-600 dark:text-blue-400 text-[11px] mt-0.5 truncate font-mono">
                          {existingBrief.reference_links}
                        </p>
                      </div>
                    )}
                    {existingBrief.reference_images && existingBrief.reference_images.length > 0 && (
                      <div className="pt-2 border-t border-gray-100 dark:border-gray-800">
                        <span className="text-[10px] uppercase font-bold text-purple-600 dark:text-purple-400 block mb-1.5 flex items-center gap-1">
                          <ImageIcon size={12} /> Reference Images ({existingBrief.reference_images.length})
                        </span>
                        <div className="flex items-center gap-2 flex-wrap">
                          {existingBrief.reference_images.map((img: any, idx: number) => {
                            const imgUrl = typeof img === "string" ? img : img?.url;
                            const imgName = typeof img === "string" ? `Brief Ref ${idx + 1}` : (img?.name || `Brief Ref ${idx + 1}`);
                            return (
                              <button
                                key={idx}
                                type="button"
                                onClick={() => setActivePreviewImage({ url: imgUrl, name: imgName })}
                                className="w-12 h-12 rounded-xl overflow-hidden border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 hover:ring-2 hover:ring-purple-500 transition-all shadow-xs shrink-0"
                                title={imgName}
                              >
                                <img src={imgUrl} alt={imgName} className="w-full h-full object-cover hover:scale-105 transition-transform" />
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Card 5: Dimensions & Print Specs */}
                  <div className="p-5 rounded-2xl border border-gray-200 dark:border-gray-800 bg-gray-50/60 dark:bg-gray-900/50 space-y-3">
                    <span className="font-bold text-purple-600 dark:text-purple-400 uppercase text-[10px] tracking-wider block">
                      5. Packaging & Dimensions
                    </span>
                    <div>
                      <span className="text-[10px] uppercase font-bold text-gray-400">Exact Dimensions</span>
                      <p className="font-extrabold text-sm text-gray-900 dark:text-white mt-0.5 font-mono">
                        {existingBrief.dimensions || "N/A"}
                      </p>
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-[11px]">
                      <div>
                        <span className="text-[10px] uppercase font-bold text-gray-400">Container Label</span>
                        <p className="text-gray-800 dark:text-gray-200 mt-0.5">{existingBrief.container_label_type || "-"}</p>
                      </div>
                      <div>
                        <span className="text-[10px] uppercase font-bold text-gray-400">Printing Details</span>
                        <p className="text-gray-800 dark:text-gray-200 mt-0.5">{existingBrief.printing_details || "-"}</p>
                      </div>
                    </div>
                  </div>

                  {/* Card 6: PDP, Content & Tone */}
                  <div className="p-5 rounded-2xl border border-gray-200 dark:border-gray-800 bg-gray-50/60 dark:bg-gray-900/50 space-y-3">
                    <span className="font-bold text-purple-600 dark:text-purple-400 uppercase text-[10px] tracking-wider block">
                      6. Content & Digital Assets
                    </span>
                    <div>
                      <span className="text-[10px] uppercase font-bold text-gray-400">Tone of Voice</span>
                      <p className="text-gray-800 dark:text-gray-200 text-xs font-semibold mt-0.5">
                        {existingBrief.tone_of_voice || "Brand standard"}
                      </p>
                    </div>
                    {existingBrief.seo_keywords && (
                      <div>
                        <span className="text-[10px] uppercase font-bold text-gray-400">SEO Keywords</span>
                        <p className="text-gray-600 dark:text-gray-300 text-[11px] mt-0.5">{existingBrief.seo_keywords}</p>
                      </div>
                    )}
                    <div className="flex items-center gap-2 pt-1 text-[11px]">
                      {existingBrief.pdp_image_req && (
                        <span className="px-2 py-0.5 rounded bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border border-blue-200 font-bold text-[10px]">
                          PDP Images
                        </span>
                      )}
                      {existingBrief.amazon_a_plus_req && (
                        <span className="px-2 py-0.5 rounded bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300 border border-purple-200 font-bold text-[10px]">
                          Amazon A+
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="py-12 border border-dashed border-gray-200 dark:border-gray-800 rounded-2xl flex flex-col items-center justify-center text-center p-6 space-y-3">
                  <div className="w-12 h-12 rounded-2xl bg-purple-50 dark:bg-purple-950/40 text-purple-600 dark:text-purple-400 flex items-center justify-center">
                    <FileText size={24} />
                  </div>
                  <div>
                    <p className="font-bold text-sm text-gray-800 dark:text-gray-200">Creative Brief Has Not Been Filled Yet</p>
                    <p className="text-xs text-gray-500 max-w-md mx-auto mt-1">
                      Please fill out the 12-section brief to specify product deliverables, packaging dimensions, target audience, and marketing requirements for Stage 2 signoff.
                    </p>
                  </div>
                  <button
                    onClick={() => router.push(`/project-house/npd-tickets/${ticketId}/create-brief`)}
                    className="flex items-center gap-2 bg-purple-600 hover:bg-purple-700 text-white px-5 py-2.5 rounded-xl font-bold text-xs shadow-md shadow-purple-500/20 active:scale-95 transition-all"
                  >
                    <Plus size={15} /> Fill Creative Brief Form Now
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: TRACK PROGRESS & TASKS */}
      {activeTab === "tasks" && (
            <div className="space-y-6">
              {/* Metrics Summary Strip with Active Highlighting */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                <div
                  onClick={() => setTaskFilter("all")}
                  className={`p-3.5 rounded-xl border cursor-pointer transition-all ${
                    taskFilter === "all" ? "ring-2 ring-blue-500 bg-blue-50/50 dark:bg-blue-950/30 border-blue-300" : "bg-gray-50 dark:bg-gray-800/40 border-gray-200 dark:border-gray-800 hover:bg-gray-100/60"
                  }`}
                >
                  <span className="text-[10px] uppercase font-bold text-gray-400 block">All Tasks</span>
                  <span className="text-xl font-black text-gray-900 dark:text-white mt-0.5 block">{taskCounts.total}</span>
                </div>

                <div
                  onClick={() => setTaskFilter("pending")}
                  className={`p-3.5 rounded-xl border cursor-pointer transition-all ${
                    taskFilter === "pending" ? "ring-2 ring-amber-500 bg-amber-50/50 dark:bg-amber-950/30 border-amber-300" : "bg-gray-50 dark:bg-gray-800/40 border-gray-200 dark:border-gray-800 hover:bg-gray-100/60"
                  }`}
                >
                  <span className="text-[10px] uppercase font-bold text-amber-600 block">Pending</span>
                  <span className="text-xl font-black text-amber-600 mt-0.5 block">{taskCounts.pending}</span>
                  {taskCounts.onHold > 0 && (
                    <span className="text-[10px] font-semibold text-amber-600/80 block mt-0.5">
                      Includes {taskCounts.onHold} On Hold
                    </span>
                  )}
                </div>

                <div
                  onClick={() => setTaskFilter("in_progress")}
                  className={`p-3.5 rounded-xl border cursor-pointer transition-all ${
                    taskFilter === "in_progress" ? "ring-2 ring-blue-500 bg-blue-50/50 dark:bg-blue-950/30 border-blue-300" : "bg-gray-50 dark:bg-gray-800/40 border-gray-200 dark:border-gray-800 hover:bg-gray-100/60"
                  }`}
                >
                  <span className="text-[10px] uppercase font-bold text-blue-600 block">In Progress</span>
                  <span className="text-xl font-black text-blue-600 mt-0.5 block">{taskCounts.inProgress}</span>
                  {taskCounts.inProgressOverdue > 0 && (
                    <span className="text-[10px] font-semibold text-rose-500 block mt-0.5">
                      {taskCounts.inProgressOverdue} past deadline
                    </span>
                  )}
                </div>

                <div
                  onClick={() => setTaskFilter("overdue")}
                  className={`p-3.5 rounded-xl border cursor-pointer transition-all ${
                    taskFilter === "overdue" ? "ring-2 ring-rose-500 bg-rose-50/50 dark:bg-rose-950/30 border-rose-300" : "bg-gray-50 dark:bg-gray-800/40 border-gray-200 dark:border-gray-800 hover:bg-gray-100/60"
                  }`}
                >
                  <span className="text-[10px] uppercase font-bold text-rose-600 block flex items-center gap-1">
                    <Flame size={12} /> Overdue / Escalated
                  </span>
                  <span className="text-xl font-black text-rose-600 mt-0.5 block">{taskCounts.overdue}</span>
                  {taskCounts.overdue > 0 && (
                    <span className="text-[10px] font-semibold text-rose-500/80 block mt-0.5">
                      {taskCounts.overdueStatus > 0 && taskCounts.pastDueActive > 0
                        ? `${taskCounts.overdueStatus} status • ${taskCounts.pastDueActive} past due`
                        : taskCounts.overdueStatus > 0
                        ? `${taskCounts.overdueStatus} Overdue status`
                        : `${taskCounts.pastDueActive} past deadline`}
                    </span>
                  )}
                </div>

                <div
                  onClick={() => setTaskFilter("completed")}
                  className={`p-3.5 rounded-xl border cursor-pointer transition-all ${
                    taskFilter === "completed" ? "ring-2 ring-emerald-500 bg-emerald-50/50 dark:bg-emerald-950/30 border-emerald-300" : "bg-gray-50 dark:bg-gray-800/40 border-gray-200 dark:border-gray-800 hover:bg-gray-100/60"
                  }`}
                >
                  <span className="text-[10px] uppercase font-bold text-emerald-600 block">Completed</span>
                  <span className="text-xl font-black text-emerald-600 mt-0.5 block">{taskCounts.completed}</span>
                </div>
              </div>

              {/* Advanced Filter Toolbar */}
              <div className="bg-gray-50/80 dark:bg-gray-800/40 p-3 rounded-2xl border border-gray-200 dark:border-gray-800 space-y-3">
                <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
                  {/* Search Bar */}
                  <div className="flex-1 flex items-center gap-2 relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                    <input
                      type="text"
                      value={taskSearchQuery}
                      onChange={(e) => setTaskSearchQuery(e.target.value)}
                      placeholder="Search tasks by details, owner name, or status..."
                      className="w-full pl-9 pr-8 py-2 text-xs bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 text-gray-900 dark:text-gray-100 placeholder-gray-400 shadow-xs"
                    />
                    {taskSearchQuery && (
                      <button
                        onClick={() => setTaskSearchQuery("")}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 text-xs w-4 h-4 flex items-center justify-center rounded-full hover:bg-gray-100 dark:hover:bg-gray-800"
                        title="Clear search"
                      >
                        ✕
                      </button>
                    )}
                  </div>

                  {/* Filter Dropdowns & Toggles */}
                  <div className="flex items-center gap-2 flex-wrap">
                    {/* Owner Selector */}
                    <div className="flex items-center gap-1.5 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 px-3 py-1.5 rounded-xl shadow-xs">
                      <UserIcon size={13} className="text-gray-400 shrink-0" />
                      <select
                        value={taskOwnerFilter}
                        onChange={(e) => setTaskOwnerFilter(e.target.value)}
                        className="text-xs bg-transparent outline-none text-gray-800 dark:text-gray-200 font-medium cursor-pointer"
                      >
                        <option value="all">All Owners ({tasks.length})</option>
                        {uniqueTaskOwners.map((owner) => {
                          const count = tasks.filter((t: any) => String(t.owner_id) === owner.id).length;
                          return (
                            <option key={owner.id} value={owner.id}>
                              {owner.name} ({count})
                            </option>
                          );
                        })}
                      </select>
                    </div>

                    {/* Task Type Selector */}
                    <div className="flex items-center gap-1.5 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 px-3 py-1.5 rounded-xl shadow-xs">
                      <Tag size={13} className="text-gray-400 shrink-0" />
                      <select
                        value={taskTypeFilter}
                        onChange={(e) => setTaskTypeFilter(e.target.value)}
                        className="text-xs bg-transparent outline-none text-gray-800 dark:text-gray-200 font-medium cursor-pointer"
                      >
                        <option value="all">All Types</option>
                        <option value="Procurement">🛒 Procurement</option>
                        <option value="Production">⚙️ Production</option>
                        <option value="Marketing">📢 Marketing</option>
                        <option value="Creative">🎨 Creative</option>
                        <option value="General">📋 General</option>
                      </select>
                    </div>

                    {/* Channel Filter */}
                    <div className="flex items-center gap-1.5 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 px-3 py-1.5 rounded-xl shadow-xs">
                      <Layers size={13} className="text-indigo-500 shrink-0" />
                      <select
                        value={taskChannelFilter}
                        onChange={(e) => setTaskChannelFilter(e.target.value)}
                        className="text-xs bg-transparent outline-none text-gray-800 dark:text-gray-200 font-medium cursor-pointer"
                      >
                        <option value="all">All Channels</option>
                        {templateChannels.map((ch) => (
                          <option key={ch} value={ch}>
                            {ch}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Target Deadline Filter */}
                    <div className="flex items-center gap-1.5 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 px-3 py-1.5 rounded-xl shadow-xs">
                      <Calendar size={13} className="text-gray-400 shrink-0" />
                      <select
                        value={taskDeadlineFilter}
                        onChange={(e: any) => setTaskDeadlineFilter(e.target.value)}
                        className="text-xs bg-transparent outline-none text-gray-800 dark:text-gray-200 font-medium cursor-pointer"
                      >
                        <option value="all">📅 All Deadlines</option>
                        <option value="overdue">⚠️ Overdue Tasks</option>
                        <option value="due_today">⚡ Due Today</option>
                        <option value="next_7_days">🔥 Next 7 Days</option>
                        <option value="this_month">🗓️ This Month</option>
                        <option value="has_revised">🔄 Revised Date Only</option>
                        <option value="custom">📆 Custom Date Range</option>
                      </select>
                    </div>

                    {taskDeadlineFilter === "custom" && (
                      <div className="flex items-center gap-1.5 bg-white dark:bg-gray-900 border border-blue-300 dark:border-blue-800 px-2.5 py-1 rounded-xl shadow-xs">
                        <span className="text-[10px] font-bold text-gray-400">From:</span>
                        <input
                          type="date"
                          value={taskDeadlineFrom}
                          onChange={(e) => setTaskDeadlineFrom(e.target.value)}
                          className="text-xs bg-transparent outline-none text-gray-800 dark:text-gray-200 font-medium"
                        />
                        <span className="text-[10px] font-bold text-gray-400">To:</span>
                        <input
                          type="date"
                          value={taskDeadlineTo}
                          onChange={(e) => setTaskDeadlineTo(e.target.value)}
                          className="text-xs bg-transparent outline-none text-gray-800 dark:text-gray-200 font-medium"
                        />
                      </div>
                    )}

                    {/* Sort Dropdown */}
                    <div className="flex items-center gap-1.5 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 px-3 py-1.5 rounded-xl shadow-xs">
                      <ArrowUpDown size={13} className="text-gray-400 shrink-0" />
                      <select
                        value={taskSortBy}
                        onChange={(e: any) => setTaskSortBy(e.target.value)}
                        className="text-xs bg-transparent outline-none text-gray-800 dark:text-gray-200 font-medium cursor-pointer"
                      >
                        <option value="order">Sort: Sequence Order</option>
                        <option value="deadline_asc">Sort: Earliest Deadline</option>
                        <option value="deadline_desc">Sort: Latest Deadline</option>
                      </select>
                    </div>

                    {/* Has Images Toggle */}
                    <button
                      type="button"
                      onClick={() => setTaskHasImagesOnly(!taskHasImagesOnly)}
                      className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold transition-all border shadow-xs ${
                        taskHasImagesOnly
                          ? "bg-purple-600 text-white border-purple-600 shadow-purple-500/20"
                          : "bg-white dark:bg-gray-900 text-gray-600 dark:text-gray-300 border-gray-200 dark:border-gray-700 hover:bg-gray-50"
                      }`}
                      title="Filter tasks that have reference images attached"
                    >
                      <ImageIcon size={13} />
                      <span>Has Images ({taskCounts.withImages})</span>
                    </button>
                  </div>
                </div>

                {/* Filter Summary & Active Filter Chips */}
                {(taskOwnerFilter !== "all" || taskTypeFilter !== "all" || taskChannelFilter !== "all" || taskDeadlineFilter !== "all" || taskSearchQuery.trim() || taskFilter !== "all" || taskHasImagesOnly || taskSortBy !== "order") && (
                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-gray-200/70 dark:border-gray-700/60 flex-wrap text-xs">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-[11px] font-bold text-gray-400 flex items-center gap-1 mr-1">
                        <Filter size={11} /> Showing {filteredTasks.length} of {tasks.length} tasks:
                      </span>

                      {taskFilter !== "all" && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-bold bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300">
                          Status: {taskFilter === "in_progress" ? "In Progress" : taskFilter}
                          <button onClick={() => setTaskFilter("all")} className="hover:text-rose-600 ml-0.5">✕</button>
                        </span>
                      )}

                      {taskTypeFilter !== "all" && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-bold bg-pink-100 text-pink-800 dark:bg-pink-950/60 dark:text-pink-300">
                          Type: {taskTypeFilter}
                          <button onClick={() => setTaskTypeFilter("all")} className="hover:text-rose-600 ml-0.5">✕</button>
                        </span>
                      )}

                      {taskChannelFilter !== "all" && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-bold bg-indigo-100 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300">
                          Channel: {taskChannelFilter}
                          <button onClick={() => setTaskChannelFilter("all")} className="hover:text-rose-600 ml-0.5">✕</button>
                        </span>
                      )}

                      {taskOwnerFilter !== "all" && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-bold bg-purple-100 text-purple-800 dark:bg-purple-950/60 dark:text-purple-300">
                          Owner: {uniqueTaskOwners.find((o) => o.id === taskOwnerFilter)?.name || "Selected"}
                          <button onClick={() => setTaskOwnerFilter("all")} className="hover:text-rose-600 ml-0.5">✕</button>
                        </span>
                      )}

                      {taskDeadlineFilter !== "all" && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-bold bg-indigo-100 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300">
                          Deadline: {taskDeadlineFilter === "custom" ? `${taskDeadlineFrom || "..."} → ${taskDeadlineTo || "..."}` : taskDeadlineFilter.replace(/_/g, " ")}
                          <button
                            onClick={() => {
                              setTaskDeadlineFilter("all");
                              setTaskDeadlineFrom("");
                              setTaskDeadlineTo("");
                            }}
                            className="hover:text-rose-600 ml-0.5"
                          >
                            ✕
                          </button>
                        </span>
                      )}

                      {taskHasImagesOnly && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                          Has Images
                          <button onClick={() => setTaskHasImagesOnly(false)} className="hover:text-rose-600 ml-0.5">✕</button>
                        </span>
                      )}

                      {taskSearchQuery.trim() && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-bold bg-gray-200 text-gray-800 dark:bg-gray-800 dark:text-gray-200">
                          Search: "{taskSearchQuery}"
                          <button onClick={() => setTaskSearchQuery("")} className="hover:text-rose-600 ml-0.5">✕</button>
                        </span>
                      )}
                    </div>

                    <button
                      onClick={() => {
                        setTaskOwnerFilter("all");
                        setTaskTypeFilter("all");
                        setTaskChannelFilter("all");
                        setTaskDeadlineFilter("all");
                        setTaskDeadlineFrom("");
                        setTaskDeadlineTo("");
                        setTaskSearchQuery("");
                        setTaskFilter("all");
                        setTaskHasImagesOnly(false);
                        setTaskSortBy("order");
                      }}
                      className="text-[11px] font-bold text-rose-600 hover:text-rose-700 hover:underline cursor-pointer"
                    >
                      Reset All Filters
                    </button>
                  </div>
                )}
              </div>

              {/* Tasks Table */}
              <div className="border border-gray-200 dark:border-gray-800 rounded-2xl overflow-hidden shadow-sm">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse min-w-[1000px]">
                    <thead>
                      <tr className="bg-gray-50 dark:bg-gray-900/60 text-gray-500 dark:text-gray-400 text-[10px] uppercase font-black tracking-wider border-b border-gray-200 dark:border-gray-800">
                        <th className="px-4 py-3.5 w-12 text-center">#</th>
                        <th className="px-5 py-3.5 font-bold min-w-[200px]">Task Details</th>
                        <th className="px-3 py-3.5 font-bold text-center min-w-[110px]">Type</th>
                        <th className="px-4 py-3.5 font-bold text-center min-w-[150px]">Reference Images</th>
                        <th className="px-5 py-3.5 font-bold min-w-[130px]">Assigned Owner</th>
                        <th className="px-5 py-3.5 font-bold min-w-[130px]">Target Deadline</th>
                        <th className="px-5 py-3.5 font-bold min-w-[120px]">Status</th>
                        <th className="px-4 py-3.5 font-bold text-center w-16">Remarks</th>
                        <th className="px-4 py-3.5 font-bold text-right w-20">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100 dark:divide-gray-800 text-xs text-gray-900 dark:text-gray-100">
                      {filteredTasks.length > 0 ? (
                        filteredTasks.map((tk: any, index: number) => {
                          const isOverdue = tk.is_overdue || tk.status === "Overdue" || tk.status === "Escalated";
                          const ownerDisplayName = getTaskOwnerDisplayName(tk.owner_name, tk.owner_email);
                          const refImages = Array.isArray(tk.reference_images) ? tk.reference_images : [];

                          return (
                            <tr
                              key={tk.id}
                              className={`hover:bg-gray-50/80 dark:hover:bg-gray-800/40 transition-colors ${
                                isOverdue ? "bg-rose-50/20 dark:bg-rose-950/10" : ""
                              }`}
                            >
                              <td className="px-4 py-4 text-center font-black text-gray-400">
                                {tk.stage_order || index + 1}
                              </td>
                              <td className="px-5 py-4">
                                <p className="font-bold text-gray-900 dark:text-white">{tk.task_details}</p>
                                <div className="flex items-center gap-1.5 flex-wrap mt-1">
                                  {tk.is_standard && (
                                    <span className="text-[9px] font-semibold uppercase text-purple-600 dark:text-purple-400 bg-purple-50 dark:bg-purple-950/40 px-1.5 py-0.5 rounded">
                                      Standard Milestone
                                    </span>
                                  )}
                                  {tk.channel && (
                                    <span className="text-[9px] font-black uppercase text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200/70 dark:border-indigo-800 px-1.5 py-0.5 rounded">
                                      {tk.channel}
                                    </span>
                                  )}
                                  {tk.collection_part && (
                                    <span className="text-[9px] font-semibold text-teal-700 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/40 px-1.5 py-0.5 rounded">
                                      {tk.collection_part}
                                    </span>
                                  )}
                                  {tk.template_name && (
                                    <span className="text-[9px] font-semibold text-gray-500 dark:text-gray-400 bg-gray-100 dark:bg-gray-800 px-1.5 py-0.5 rounded">
                                      Tpl: {tk.template_name}
                                    </span>
                                  )}
                                  {tk.linked_source_ticket_id && (
                                    <Link
                                      href={`/project-house/npd-tickets/${tk.linked_source_ticket_id}`}
                                      className="inline-flex items-center gap-1 text-[9px] font-bold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800 px-1.5 py-0.5 rounded hover:underline"
                                      title={`Linked from Ticket #${tk.linked_source_ticket_id}${tk.linked_source_ticket_name ? ` (${tk.linked_source_ticket_name})` : ""}`}
                                    >
                                      <Link2 size={10} />
                                      {tk.sync_linked_status ? "Synced" : "From"} #{tk.linked_source_ticket_id}
                                    </Link>
                                  )}
                                  {Array.isArray(tk.linked_skus) &&
                                    tk.linked_skus.map((skuObj: any, sIdx: number) => (
                                      <span
                                        key={`${skuObj?.sku || sIdx}-${sIdx}`}
                                        className="inline-flex items-center gap-1 text-[9px] font-bold text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800 px-1.5 py-0.5 rounded"
                                        title={skuObj?.name || skuObj?.sku}
                                      >
                                        <Tag size={9} />
                                        {skuObj?.sku}
                                      </span>
                                    ))}
                                </div>
                              </td>

                              {/* Task Type Column */}
                              <td className="px-3 py-4 text-center">
                                <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black border tracking-wide whitespace-nowrap shadow-xs ${getTaskTypeBadge(tk.task_type)}`}>
                                  <span>{getTaskTypeIcon(tk.task_type)}</span>
                                  <span>{tk.task_type || "General"}</span>
                                </span>
                              </td>

                              {/* Reference Images Column */}
                              <td className="px-4 py-4 text-center">
                                <div className="flex items-center justify-center gap-1.5 flex-wrap max-w-[180px] mx-auto">
                                  {refImages.length > 0 ? (
                                    <>
                                      {refImages.slice(0, 3).map((img: any, i: number) => {
                                        const imgUrl = typeof img === "string" ? img : img?.url;
                                        const imgName = typeof img === "string" ? `Ref Image ${i + 1}` : (img?.name || `Ref Image ${i + 1}`);
                                        return (
                                          <button
                                            key={i}
                                            type="button"
                                            onClick={() => setActivePreviewImage({ url: imgUrl, name: imgName })}
                                            className="relative group w-8 h-8 rounded-lg overflow-hidden border border-gray-200 dark:border-gray-700 hover:ring-2 hover:ring-blue-500 transition-all flex-shrink-0 bg-gray-100 dark:bg-gray-800"
                                            title={imgName}
                                          >
                                            <img
                                              src={imgUrl}
                                              alt={imgName}
                                              className="w-full h-full object-cover group-hover:scale-110 transition-transform"
                                            />
                                          </button>
                                        );
                                      })}
                                      {refImages.length > 3 && (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            const firstImg = refImages[0];
                                            setActivePreviewImage({
                                              url: typeof firstImg === "string" ? firstImg : firstImg?.url,
                                              name: `+${refImages.length - 3} more reference image(s)`,
                                            });
                                          }}
                                          className="w-8 h-8 rounded-lg bg-gray-100 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-[10px] font-bold text-gray-600 dark:text-gray-300 flex items-center justify-center hover:bg-gray-200 transition-all"
                                          title={`View all ${refImages.length} images`}
                                        >
                                          +{refImages.length - 3}
                                        </button>
                                      )}
                                      <label
                                        className="w-7 h-7 rounded-lg border border-dashed border-gray-300 dark:border-gray-700 hover:border-blue-500 hover:bg-blue-50 dark:hover:bg-blue-950/30 text-gray-400 hover:text-blue-600 flex items-center justify-center cursor-pointer transition-all"
                                        title="Upload more reference images"
                                      >
                                        <Plus size={13} />
                                        <input
                                          type="file"
                                          multiple
                                          accept="image/*"
                                          className="hidden"
                                          onChange={(e) => handleQuickTaskImageUpload(tk.id, e.target.files)}
                                        />
                                      </label>
                                    </>
                                  ) : (
                                    <label
                                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-dashed border-gray-300 dark:border-gray-700 hover:border-blue-500 hover:bg-blue-50 dark:hover:bg-blue-950/30 text-[11px] font-medium text-gray-400 hover:text-blue-600 cursor-pointer transition-all"
                                      title="Add reference image"
                                    >
                                      <ImageIcon size={12} />
                                      <span>+ Image</span>
                                      <input
                                        type="file"
                                        multiple
                                        accept="image/*"
                                        className="hidden"
                                        onChange={(e) => handleQuickTaskImageUpload(tk.id, e.target.files)}
                                      />
                                    </label>
                                  )}
                                </div>
                              </td>

                              {/* Assigned Owner: Displays Only First Name */}
                              <td className="px-5 py-4">
                                <div className="flex items-center gap-2">
                                  <div className="w-7 h-7 rounded-full bg-blue-100 dark:bg-blue-900/40 text-blue-600 flex items-center justify-center font-bold text-xs uppercase shadow-sm">
                                    {ownerDisplayName.charAt(0)}
                                  </div>
                                  <div>
                                    <p className="font-bold text-gray-900 dark:text-white text-xs">
                                      {ownerDisplayName}
                                    </p>
                                    {tk.owner_email && (
                                      <p className="text-[10px] text-gray-400 truncate max-w-[140px]" title={tk.owner_email}>
                                        {tk.owner_email}
                                      </p>
                                    )}
                                  </div>
                                </div>
                              </td>

                              <td className="px-5 py-4">
                                <div className="space-y-0.5">
                                  <p
                                    className={`font-bold flex items-center gap-1 ${
                                      isOverdue ? "text-rose-600 dark:text-rose-400" : "text-gray-700 dark:text-gray-300"
                                    }`}
                                  >
                                    <Calendar size={12} />
                                    {tk.deadline ? formatDateGlobal(tk.deadline) : "None"}
                                  </p>
                                  {tk.revised_deadline && (
                                    <p className="text-[10px] text-purple-600 dark:text-purple-400 font-semibold">
                                      Rev: {formatDateGlobal(tk.revised_deadline)}
                                    </p>
                                  )}
                                  {isOverdue && tk.status !== "Completed" && (
                                    <span className="text-[9px] font-black uppercase text-rose-600 bg-rose-100 dark:bg-rose-950/50 px-1.5 py-0.5 rounded inline-block">
                                      Overdue!
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="px-5 py-4">
                                <select
                                  value={tk.status}
                                  onChange={(e) => handleQuickStatusChange(tk.id, e.target.value)}
                                  className={`text-[11px] font-bold px-2.5 py-1.5 rounded-lg border outline-none cursor-pointer ${
                                    tk.status === "Completed"
                                      ? "bg-emerald-50 text-emerald-700 border-emerald-300 dark:bg-emerald-950/40 dark:text-emerald-300"
                                      : tk.status === "In Progress"
                                      ? "bg-blue-50 text-blue-700 border-blue-300 dark:bg-blue-950/40 dark:text-blue-300"
                                      : tk.status === "Overdue" || tk.status === "Escalated"
                                      ? "bg-rose-50 text-rose-700 border-rose-300 dark:bg-rose-950/40 dark:text-rose-300"
                                      : "bg-amber-50 text-amber-700 border-amber-300 dark:bg-amber-950/40 dark:text-amber-300"
                                  }`}
                                >
                                  <option value="Pending">Pending</option>
                                  <option value="In Progress">In Progress</option>
                                  <option value="Completed">Completed</option>
                                  <option value="Overdue">Overdue / Escalated</option>
                                  <option value="On Hold">On Hold</option>
                                </select>
                              </td>
                              <td className="px-5 py-4 text-center">
                                <button
                                  onClick={() => handleOpenRemarks(tk)}
                                  className="relative p-2 rounded-xl border border-gray-200 dark:border-gray-800 hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-600 dark:text-gray-300 transition-all"
                                  title="Task Remarks History"
                                >
                                  <MessageSquare size={14} />
                                  {tk.remarks && tk.remarks.length > 0 && (
                                    <span className="absolute -top-1 -right-1 bg-purple-600 text-white text-[9px] w-4 h-4 rounded-full flex items-center justify-center font-bold">
                                      {tk.remarks.length}
                                    </span>
                                  )}
                                </button>
                              </td>
                              <td className="px-5 py-4 text-right">
                                <div className="flex items-center justify-end gap-1.5">
                                  <button
                                    onClick={() => setLinkToTicketsTask(tk)}
                                    className="p-1.5 rounded-lg border border-gray-200 dark:border-gray-800 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400 transition-all"
                                    title="Link / Copy this task to another NPD Ticket"
                                  >
                                    <Link2 size={14} />
                                  </button>
                                  <button
                                    onClick={() => {
                                      setPushToTemplateTask(tk);
                                      setPushTargetTemplateId(
                                        appliedTemplateIds.length > 0
                                          ? String(appliedTemplateIds[0])
                                          : ""
                                      );
                                    }}
                                    className="p-1.5 rounded-lg border border-gray-200 dark:border-gray-800 hover:bg-purple-50 dark:hover:bg-purple-950/40 text-purple-600 dark:text-purple-400 transition-all"
                                    title="Enable / Save this task in a Template"
                                  >
                                    <Layers size={14} />
                                  </button>
                                  <button
                                    onClick={() => handleOpenEditTask(tk)}
                                    className="p-1.5 rounded-lg border border-gray-200 dark:border-gray-800 hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-600 dark:text-gray-300 transition-all"
                                    title="Edit Task"
                                  >
                                    <Edit2 size={14} />
                                  </button>
                                  {(isOwner || isAdmin) && (
                                    <button
                                      onClick={() => handleDeleteTask(tk.id)}
                                      className="p-1.5 rounded-lg border border-gray-200 dark:border-gray-800 hover:bg-rose-50 text-gray-400 hover:text-rose-600 transition-all"
                                      title="Delete Task"
                                    >
                                      <Trash2 size={14} />
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })
                      ) : (
                        <tr>
                          <td colSpan={8} className="px-6 py-12 text-center text-gray-400">
                            <Clock size={32} className="mx-auto mb-2 opacity-40" />
                            <p className="font-bold text-sm uppercase">No tasks recorded yet</p>
                            <p className="text-xs mt-1">
                              Click "Pre-fill Standard Milestones" or "+ Add Task" to start tracking NPD workflow.
                            </p>
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* ── LINKED SKUS & SUPPLY CHAIN READINESS TRACKER (PR, PO, DELIVERY TIMELINE, LIVE STOCK, PRODUCTION) ── */}
              <NpdSkuSupplyChainTracker
                ticketId={ticket.id}
                ticketName={ticket.project_name}
                ticketDeadline={ticket.deadline}
                ticketOwnerId={ticket.owner_id}
                onCreateTaskForSkus={(selectedSkus) => {
                  const defaultSyncTpl =
                    appliedTemplateIds.length > 0 ? String(appliedTemplateIds[0]) : "";
                  setTaskSkuSearch("");
                  setCrossTicketSearch("");
                  setTaskForm({
                    task_details: "",
                    owner_id: String(ticket.owner_id || ""),
                    designated_manager_id: "",
                    deadline: ticket.deadline || "",
                    revised_deadline: "",
                    status: "Pending",
                    task_type: "General",
                    channel: "General",
                    collection_part: ticket.collection || "",
                    sync_to_template: false,
                    sync_template_id: defaultSyncTpl,
                    stage_order: tasks.length + 1,
                    reference_images: [],
                    linked_skus: selectedSkus,
                    also_link_to_ticket_ids: [],
                    sync_linked_status: false,
                  });
                  setIsCreateTaskOpen(true);
                }}
              />
            </div>
          )}

          {/* TAB 3: COSTING, BOM & SKUS COMBINED */}
          {activeTab === "costing" && (
            <div className="space-y-8">
              <NpdCostingTab
                ticketId={ticket.id}
                ticketName={ticket.project_name}
                isReadOnly={false}
              />

              {/* Combined Linked Created SKUs Section */}
              <div className="pt-6 border-t border-gray-200 dark:border-gray-800 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-gray-50/70 dark:bg-gray-950/30 p-4 rounded-xl border border-gray-200 dark:border-gray-800">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="font-extrabold text-gray-900 dark:text-white text-base flex items-center gap-2">
                        <Layers size={18} className="text-purple-600 dark:text-purple-400" /> Linked Created SKUs
                      </h3>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300 border border-purple-200">
                        {linkedProducts.length} SKU{linkedProducts.length === 1 ? "" : "s"}
                      </span>
                    </div>
                    <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                      Finished goods & packaging items created in Product Master tagged with this NPD ticket #{ticket.id}.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => refetchProducts()}
                      className="p-2 rounded-xl border border-gray-200 dark:border-gray-800 hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-600 dark:text-gray-300 transition-all text-xs font-bold flex items-center gap-1.5"
                      title="Refresh Linked SKUs"
                    >
                      <RefreshCcw size={13} className={isProductsLoading ? "animate-spin" : ""} /> Refresh
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsLinkSkuModalOpen(true)}
                      className="flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white px-3.5 py-2 rounded-xl text-xs font-bold shadow-md shadow-indigo-500/20 active:scale-95 transition-all cursor-pointer"
                    >
                      <Plus size={14} /> + Link Existing SKU
                    </button>
                    <button
                      type="button"
                      onClick={() => router.push(`/product-master/product-type?npd_ticket_id=${ticket.id}`)}
                      className="flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white px-3.5 py-2 rounded-xl text-xs font-bold shadow-md shadow-blue-500/20 active:scale-95 transition-all cursor-pointer"
                    >
                      <Plus size={14} /> + Create New SKU
                    </button>
                  </div>
                </div>

                <div className="border border-gray-200 dark:border-gray-800 rounded-2xl overflow-hidden shadow-sm">
                  <table className="w-full text-left border-collapse min-w-[700px]">
                    <thead>
                      <tr className="bg-gray-50 dark:bg-gray-900/60 text-gray-500 dark:text-gray-400 text-[10px] uppercase font-black tracking-wider border-b border-gray-200 dark:border-gray-800">
                        <th className="px-5 py-3.5 font-bold">SKU Code</th>
                        <th className="px-5 py-3.5 font-bold">Product Name</th>
                        <th className="px-5 py-3.5 font-bold">Type</th>
                        <th className="px-5 py-3.5 font-bold">COP / Price</th>
                        <th className="px-5 py-3.5 font-bold">Status</th>
                        <th className="px-5 py-3.5 font-bold text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100 dark:divide-gray-800 text-xs">
                      {linkedProducts.length > 0 ? (
                        linkedProducts.map((p: any) => (
                          <tr key={p.id} className="hover:bg-gray-50/80 dark:hover:bg-gray-800/40 transition-colors">
                            <td className="px-5 py-4 font-black text-blue-600 dark:text-blue-400">{p.sku}</td>
                            <td className="px-5 py-4 font-bold text-gray-900 dark:text-white">{p.name || "-"}</td>
                            <td className="px-5 py-4 uppercase text-[10px] font-bold text-gray-500">{p.type || "FG"}</td>
                            <td className="px-5 py-4 font-semibold text-gray-700 dark:text-gray-300">
                              COP: ₹{p.cop || 0} &bull; MRP: ₹{p.mrp || 0}
                            </td>
                            <td className="px-5 py-4">
                              <span className="px-2 py-0.5 rounded-md text-[10px] font-black uppercase bg-emerald-50 text-emerald-700 border border-emerald-200">
                                Active
                              </span>
                            </td>
                            <td className="px-5 py-4 text-right">
                              <button
                                type="button"
                                onClick={() => handleUnlinkProductFromTicket(p.id, p.sku)}
                                className="text-xs text-rose-500 hover:text-rose-700 font-bold hover:underline cursor-pointer"
                                title="Unlink SKU from this ticket"
                              >
                                Unlink
                              </button>
                            </td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td colSpan={6} className="px-6 py-10 text-center text-gray-400">
                            <Layers size={32} className="mx-auto mb-2 opacity-40" />
                            <p className="font-bold text-sm uppercase">No SKUs linked to this NPD ticket yet</p>
                            <p className="text-xs mt-1">
                              Link an existing master SKU (e.g. SET-0399) or create a new SKU in Product Master.
                            </p>
                            <div className="mt-4 flex items-center justify-center gap-3">
                              <button
                                type="button"
                                onClick={() => setIsLinkSkuModalOpen(true)}
                                className="flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 rounded-xl text-xs font-bold shadow-md shadow-indigo-500/20 active:scale-95 transition-all cursor-pointer"
                              >
                                <Plus size={14} /> + Link Existing SKU
                              </button>
                              <button
                                type="button"
                                onClick={() => router.push(`/product-master/product-type?npd_ticket_id=${ticket.id}`)}
                                className="flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-xl text-xs font-bold shadow-md shadow-blue-500/20 active:scale-95 transition-all cursor-pointer"
                              >
                                <Plus size={14} /> + Create New SKU
                              </button>
                            </div>
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>

                {/* DIALOG: LINK EXISTING SKU TO TICKET */}
                <Dialog open={isLinkSkuModalOpen} onOpenChange={setIsLinkSkuModalOpen}>
                  <DialogContent className="sm:max-w-[560px] bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 shadow-2xl p-6 rounded-2xl">
                    <DialogHeader>
                      <DialogTitle className="text-lg font-black text-gray-900 dark:text-white flex items-center gap-2">
                        <Layers className="text-indigo-600" size={20} />
                        Link Existing SKU to NPD Ticket #{ticket.id}
                      </DialogTitle>
                      <p className="text-xs text-gray-500 dark:text-gray-400">
                        Search and connect a master SKU (e.g. <span className="font-mono font-bold text-indigo-600">SET-0399</span>) from Product Master to this ticket.
                      </p>
                    </DialogHeader>

                    <div className="space-y-4 py-2">
                      <div className="space-y-1.5">
                        <label className="text-xs font-bold text-gray-700 dark:text-gray-300">
                          Select Product Master SKU <span className="text-rose-500">*</span>
                        </label>
                        <Combobox
                          options={productLinkOptions}
                          value={selectedLinkProductId}
                          onChange={(val) => setSelectedLinkProductId(val)}
                          placeholder="Search SKU code or Product Name..."
                        />
                      </div>

                      {selectedLinkProductObj && (
                        <div className="bg-indigo-50/60 dark:bg-indigo-950/20 border border-indigo-200 dark:border-indigo-800/60 p-3 rounded-xl space-y-1.5 text-xs">
                          <div className="flex items-center justify-between">
                            <span className="font-mono font-bold text-indigo-700 dark:text-indigo-300">
                              {selectedLinkProductObj.sku}
                            </span>
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase bg-indigo-100 dark:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300">
                              {selectedLinkProductObj.type || "Finished Goods"}
                            </span>
                          </div>
                          <p className="font-semibold text-gray-800 dark:text-gray-200">
                            {selectedLinkProductObj.name || "-"}
                          </p>
                          <div className="flex items-center gap-3 text-[11px] text-gray-500 dark:text-gray-400 pt-1 border-t border-indigo-200/50">
                            <span>Stock: <b>{selectedLinkProductObj.available_stock ?? 0}</b></span>
                            <span>UOM: <b>{selectedLinkProductObj.unit_of_measure || "PCS"}</b></span>
                            {selectedLinkProductObj.npd_ticket_id && (
                              <span className="text-amber-600 font-bold">
                                Currently linked to NPD #{selectedLinkProductObj.npd_ticket_id}
                              </span>
                            )}
                          </div>
                        </div>
                      )}

                      <div className="flex items-start gap-2.5 bg-gray-50 dark:bg-gray-800/50 p-3 rounded-xl border border-gray-200 dark:border-gray-700">
                        <input
                          type="checkbox"
                          id="linkBomCheckboxTab"
                          checked={linkBomChecked}
                          onChange={(e) => setLinkBomChecked(e.target.checked)}
                          className="mt-0.5 h-4 w-4 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                        />
                        <label htmlFor="linkBomCheckboxTab" className="text-xs text-gray-700 dark:text-gray-300 cursor-pointer">
                          <span className="font-bold">Auto-link all formulated BOM subcomponents</span>
                          <p className="text-[11px] text-gray-500 dark:text-gray-400">
                            Recursively tags all Raw Materials, Semi-finished goods, and Packaging components formulated in this SKU's BOM to this NPD ticket.
                          </p>
                        </label>
                      </div>
                    </div>

                    <DialogFooter className="flex items-center justify-end gap-2 pt-2">
                      <button
                        type="button"
                        onClick={() => setIsLinkSkuModalOpen(false)}
                        disabled={isSubmittingLinkSku}
                        className="px-4 py-2 border border-gray-300 dark:border-gray-700 text-gray-700 dark:text-gray-300 text-xs font-bold rounded-xl hover:bg-gray-100 cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={handleLinkProductToTicket}
                        disabled={!selectedLinkProductId || isSubmittingLinkSku}
                        className="flex items-center gap-2 px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl shadow-md shadow-indigo-600/30 disabled:opacity-50 cursor-pointer"
                      >
                        {isSubmittingLinkSku ? "Linking..." : "Link SKU to Ticket"}
                      </button>
                    </DialogFooter>
                  </DialogContent>
                </Dialog>
              </div>
            </div>
          )}

          {/* TAB 4: MARGIN CALCULATOR */}
          {activeTab === "margin" && (
            <NpdMarginCalculatorTab
              ticketId={ticket.id}
              ticketName={ticket.project_name}
              isReadOnly={false}
            />
          )}
        </div>

        {/* ── TICKET DETAILS & GOVERNANCE ── */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Main Moodboard & Ticket Info Column */}
          <div className="lg:col-span-2 space-y-6">
            {/* Ticket Information Card */}
            <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 p-6 rounded-2xl shadow-sm transition-colors space-y-6">
              <h2 className="text-lg font-black dark:text-white border-b border-gray-100 dark:border-gray-800 pb-3 uppercase tracking-wider text-xs text-gray-500">
                Ticket Information
              </h2>

              {isEditMode ? (
                <div className="space-y-6">
                  <div className="space-y-2">
                    <label className="text-xs font-bold text-gray-500 uppercase">Status</label>
                    <select
                      value={editStatus}
                      onChange={(e) => setEditStatus(e.target.value)}
                      className="w-full bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-gray-900 dark:text-white focus:ring-2 focus:ring-blue-500 outline-none"
                    >
                      <option value="Pending Approval">Pending Approval</option>
                      <option value="Raised">Raised</option>
                      <option value="In-Progress">In-Progress</option>
                      <option value="Completed">Completed</option>
                      <option value="Rejected">Rejected</option>
                    </select>
                  </div>

                  <div className="space-y-2">
                    <label className="text-xs font-bold text-gray-500 uppercase">Revised Deadline</label>
                    <input
                      type="date"
                      value={editRevisedDeadline}
                      onChange={(e) => setEditRevisedDeadline(e.target.value)}
                      className="w-full bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-gray-900 dark:text-white focus:ring-2 focus:ring-blue-500 outline-none"
                    />
                  </div>

                  <div className="space-y-2">
                    <label className="text-xs font-bold text-gray-500 uppercase">Collection</label>
                    <input
                      type="text"
                      list="npd-collection-options"
                      value={editCollection}
                      onChange={(e) => setEditCollection(e.target.value)}
                      placeholder="e.g. Winter collection 2026-27"
                      className="w-full bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-gray-900 dark:text-white focus:ring-2 focus:ring-blue-500 outline-none text-sm"
                    />
                    <datalist id="npd-collection-options">
                      <option value="Winter collection 2026-27" />
                      <option value="Wedding collection 2026-27" />
                      <option value="Gifting collection 2026-27" />
                      <option value="Avant Garde 2026-27" />
                      <option value="Festive collection 2026-27" />
                    </datalist>
                  </div>

                  <div className="space-y-2">
                    <label className="text-xs font-bold text-gray-500 uppercase">Remarks</label>
                    <textarea
                      value={editRemarks}
                      onChange={(e) => setEditRemarks(e.target.value)}
                      rows={4}
                      className="w-full bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-gray-900 dark:text-white focus:ring-2 focus:ring-blue-500 outline-none resize-none"
                    />
                  </div>

                  <div className="flex justify-end gap-3 border-t border-gray-100 dark:border-gray-800 pt-4">
                    <button
                      onClick={() => setIsEditMode(false)}
                      className="px-4 py-2 border border-gray-200 dark:border-gray-700 rounded-xl text-sm font-bold"
                    >
                      Cancel
                    </button>
                    <button
                      onClick={handleUpdate}
                      disabled={isUpdating}
                      className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white px-6 py-2 rounded-xl font-bold text-sm shadow-md transition-all"
                    >
                      <Save size={16} /> {isUpdating ? "Saving..." : "Save Changes"}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="space-y-1">
                    <span className="text-[10px] uppercase font-bold text-gray-400">Created At</span>
                    <p className="text-sm font-semibold text-gray-800 dark:text-gray-200 flex items-center gap-1.5 mt-0.5">
                      <Clock size={14} className="text-gray-400" />
                      {formatDateGlobal(ticket.created_at)}
                    </p>
                  </div>

                  <div className="space-y-1">
                    <span className="text-[10px] uppercase font-bold text-gray-400">Target Deadline</span>
                    <p className="text-sm font-semibold text-gray-800 dark:text-gray-200 flex items-center gap-1.5 mt-0.5">
                      <Calendar size={14} className="text-gray-400" />
                      {formatDateGlobal(ticket.deadline)}
                    </p>
                  </div>

                  <div className="space-y-1">
                    <span className="text-[10px] uppercase font-bold text-gray-400">Revised Deadline</span>
                    <p
                      className={`text-sm font-semibold flex items-center gap-1.5 mt-0.5 ${
                        ticket.revised_deadline ? "text-purple-600 dark:text-purple-400" : "text-gray-400 italic"
                      }`}
                    >
                      <Calendar size={14} className="text-gray-400" />
                      {ticket.revised_deadline ? formatDateGlobal(ticket.revised_deadline) : "None"}
                    </p>
                  </div>

                  <div className="space-y-1">
                    <span className="text-[10px] uppercase font-bold text-gray-400">Stage 1 Approval</span>
                    {ticket.approved_by ? (
                      <p className="text-sm font-semibold text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5 mt-0.5">
                        <ShieldCheck size={14} />
                        Approved by {ticket.approved_by_email?.split("@")[0]} on {formatDateGlobal(ticket.approved_at)}
                      </p>
                    ) : (
                      <p className="text-sm font-semibold text-gray-400 italic mt-0.5">
                        {ticket.status === "Rejected" ? "Rejected" : "Awaiting approval"}
                      </p>
                    )}
                  </div>

                  <div className="space-y-1">
                    <span className="text-[10px] uppercase font-bold text-gray-400">Collection</span>
                    <p className="text-sm font-semibold text-indigo-600 dark:text-indigo-400 flex items-center gap-1.5 mt-0.5">
                      <Sparkles size={14} className="text-indigo-500" />
                      {ticket.collection || "Winter collection 2026-27"}
                    </p>
                  </div>

                  {ticket.main_sku && (
                    <div className="space-y-1">
                      <span className="text-[10px] uppercase font-bold text-gray-400">Main Product SKU</span>
                      <p className="text-sm font-black text-indigo-600 dark:text-indigo-400 flex items-center gap-1.5 mt-0.5">
                        <Layers size={14} className="text-indigo-500" />
                        {ticket.main_sku} {ticket.main_product_name ? `• ${ticket.main_product_name}` : ""}
                      </p>
                    </div>
                  )}

                  <div className="md:col-span-2 space-y-1 pt-3 border-t border-gray-50 dark:border-gray-800/80">
                    <span className="text-[10px] uppercase font-bold text-gray-400">Remarks</span>
                    <p className="text-sm text-gray-700 dark:text-gray-300 leading-relaxed whitespace-pre-wrap mt-1">
                      {ticket.remarks || "No remarks provided."}
                    </p>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Sidebar Column */}
          <div className="space-y-6">
            <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 p-6 rounded-2xl shadow-sm transition-colors space-y-6">
              <h2 className="text-lg font-black dark:text-white border-b border-gray-100 dark:border-gray-800 pb-3 uppercase tracking-wider text-xs text-gray-500">
                Governance & Approvers
              </h2>

              <div className="space-y-4">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-full bg-blue-50 dark:bg-blue-900/30 flex items-center justify-center text-blue-600 dark:text-blue-400 border border-blue-100 dark:border-blue-800">
                    <UserIcon size={14} />
                  </div>
                  <div>
                    <span className="text-[10px] uppercase font-bold text-gray-400 block">Ticket Creator</span>
                    <span className="text-xs font-bold text-gray-800 dark:text-gray-200">{ticket.owner_email}</span>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-full bg-purple-50 dark:bg-purple-900/30 flex items-center justify-center text-purple-600 dark:text-purple-400 border border-purple-100 dark:border-purple-800">
                    <ShieldCheck size={14} />
                  </div>
                  <div>
                    <span className="text-[10px] uppercase font-bold text-gray-400 block">Designated Approvers</span>
                    <div className="mt-1 flex flex-col gap-0.5 text-[10px] font-semibold text-gray-500">
                      <span>• vivek.pawar@hairdramacompany.com</span>
                      <span>• aarti@hairdramacompany.com</span>
                      <span>• manas@hairdramacompany.com</span>
                      <span>• admin@admin.com</span>
                    </div>
                  </div>
                </div>

                <div className="mt-4 border-t border-gray-100 dark:border-gray-800 pt-4">
                  <span className="text-[10px] uppercase font-bold text-gray-400 block mb-2">Stage Audit</span>
                  <div className="space-y-3">
                    <div className="flex items-start gap-2">
                      <div
                        className={`mt-0.5 w-4 h-4 rounded-full flex items-center justify-center border ${
                          ticket.approved_by
                            ? "bg-emerald-50 border-emerald-200 text-emerald-600"
                            : "bg-gray-50 border-gray-200 text-gray-400"
                        }`}
                      >
                        {ticket.approved_by ? <CheckCircle size={10} /> : <Clock size={10} />}
                      </div>
                      <div>
                        <p className="text-xs font-bold text-gray-800 dark:text-gray-200">1. Ticket Approval</p>
                        {ticket.approved_by ? (
                          <p className="text-[10px] text-gray-500">
                            By {ticket.approved_by_email?.split("@")[0]} on {formatDateGlobal(ticket.approved_at)}
                          </p>
                        ) : (
                          <p className="text-[10px] text-gray-400 italic">Pending</p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-start gap-2">
                      <div
                        className={`mt-0.5 w-4 h-4 rounded-full flex items-center justify-center border ${
                          ticket.moodboard_approved_by_email
                            ? "bg-emerald-50 border-emerald-200 text-emerald-600"
                            : "bg-gray-50 border-gray-200 text-gray-400"
                        }`}
                      >
                        {ticket.moodboard_approved_by_email ? <CheckCircle size={10} /> : <Clock size={10} />}
                      </div>
                      <div>
                        <p className="text-xs font-bold text-gray-800 dark:text-gray-200">2. Moodboard Approval</p>
                        {ticket.moodboard_approved_by_email ? (
                          <p className="text-[10px] text-gray-500">
                            By {ticket.moodboard_approved_by_email?.split("@")[0]} on {formatDateGlobal(ticket.moodboard_approved_at)}
                          </p>
                        ) : (
                          <p className="text-[10px] text-gray-400 italic">Pending</p>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ── CREATE TASK MODAL ── */}
      <Dialog open={isCreateTaskOpen} onOpenChange={setIsCreateTaskOpen}>
        <DialogContent
          style={{ display: "flex", flexDirection: "column", maxHeight: "88vh" }}
          className="sm:max-w-[640px] max-h-[88vh] !flex !flex-col gap-0 p-0 overflow-hidden bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl shadow-2xl"
        >
          <DialogHeader className="px-6 pt-5 pb-3 border-b border-gray-100 dark:border-gray-800 shrink-0">
            <div className="flex items-center gap-3 pr-6">
              <div className="w-10 h-10 rounded-2xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                <PlusCircle size={22} />
              </div>
              <div>
                <DialogTitle className="text-base font-black text-gray-900 dark:text-white">
                  Create & Assign NPD Task
                </DialogTitle>
                <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                  NPD Ticket #{ticket.id} &bull; {ticket.project_name}
                </p>
              </div>
            </div>
          </DialogHeader>

          <form
            id="create-npd-task-form"
            onSubmit={handleCreateTask}
            className="flex-1 min-h-0 overflow-y-auto px-6 py-4 space-y-4"
          >
            {/* Quick Option: Add All Standard Milestone Tasks */}
            <div className="bg-gradient-to-r from-purple-50 via-indigo-50 to-blue-50 dark:from-purple-950/30 dark:via-indigo-950/30 dark:to-blue-950/30 border border-purple-200 dark:border-purple-800/60 rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-1.5 text-xs font-black text-purple-900 dark:text-purple-300">
                  <Sparkles size={14} className="text-purple-600 dark:text-purple-400" />
                  <span>Add Standard Tasks</span>
                </div>
                <p className="text-[11px] text-purple-700 dark:text-purple-300/80 mt-0.5">
                  Auto-adds 9 standard milestones assigned to Sanket (Creative), Bhavin (Procurement), Kusum (Production), and Aarti (Marketing) with email alerts.
                </p>
              </div>
              <button
                type="button"
                onClick={async () => {
                  setIsCreateTaskOpen(false);
                  await handlePrefillMilestones();
                }}
                className="shrink-0 px-3.5 py-1.5 bg-purple-600 hover:bg-purple-700 active:scale-95 text-white rounded-lg text-xs font-bold transition-all shadow-sm flex items-center gap-1.5 cursor-pointer"
              >
                <Sparkles size={13} /> Add Standard Tasks
              </button>
            </div>
            {/* Task Details / Presets */}
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-gray-700 dark:text-gray-300 uppercase tracking-wider flex items-center justify-between">
                <span>Task Details / Deliverable *</span>
                <span className="text-[10px] font-normal text-gray-400">Click a preset below or type custom</span>
              </label>
              <input
                type="text"
                required
                value={taskForm.task_details}
                onChange={(e) => setTaskForm({ ...taskForm, task_details: e.target.value })}
                placeholder="e.g. Sourcing fabric swatches & BOM setup..."
                className="w-full bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl px-3.5 py-2.5 text-xs text-gray-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500 font-medium"
              />

              {/* Quick Preset Buttons */}
              <div className="flex items-center gap-1.5 flex-wrap pt-1">
                <span className="text-[10px] uppercase font-bold text-gray-400">Presets:</span>
                {STANDARD_TASK_PRESETS.map((preset) => (
                  <button
                    key={preset.title}
                    type="button"
                    onClick={() => {
                      const autoOwner = getDepartmentOwnerId(preset.type);
                      setTaskForm((prev) => ({
                        ...prev,
                        task_details: preset.title,
                        task_type: preset.type,
                        owner_id: autoOwner || prev.owner_id,
                      }));
                    }}
                    className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 hover:bg-blue-100 dark:hover:bg-blue-900 transition-colors"
                  >
                    + {preset.title}
                  </button>
                ))}
              </div>
            </div>

            {/* Task Type / Department Selection */}
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-gray-700 dark:text-gray-300 uppercase tracking-wider flex items-center justify-between">
                <span>Task Department / Type *</span>
                <span className="text-[10px] text-gray-400 font-normal">Categorizes workflow in NPD</span>
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {TASK_TYPES.map((t) => (
                  <button
                    key={t.value}
                    type="button"
                    onClick={() => {
                      const autoOwner = getDepartmentOwnerId(t.value);
                      setTaskForm((prev) => ({
                        ...prev,
                        task_type: t.value,
                        owner_id: autoOwner || prev.owner_id,
                      }));
                    }}
                    className={`flex items-center justify-center gap-1.5 px-2 py-2 rounded-xl text-xs font-bold border transition-all ${
                      taskForm.task_type === t.value
                        ? `${t.color} ring-2 ring-blue-500 shadow-xs font-black`
                        : "bg-gray-50 dark:bg-gray-800 border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700"
                    }`}
                  >
                    <span>{t.icon}</span>
                    <span>{t.label}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Owner Combobox */}
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-gray-700 dark:text-gray-300 uppercase tracking-wider">
                Assigned Task Owner *
              </label>
              <Combobox
                options={userOptions}
                value={taskForm.owner_id}
                onChange={(val) => setTaskForm({ ...taskForm, owner_id: val })}
                placeholder="Search & select assignee..."
                searchPlaceholder="Type name or email..."
                emptyMessage="No matching users found."
                widthClass="w-full"
                className="rounded-xl bg-gray-50 dark:bg-gray-800 border-gray-200 dark:border-gray-700 text-xs h-10 font-medium"
              />
            </div>

            {/* Target Deadline & Sequence Order */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-gray-700 dark:text-gray-300 uppercase tracking-wider flex items-center gap-1">
                  <Calendar size={13} className="text-blue-500" /> Target Deadline *
                </label>
                <input
                  type="date"
                  required
                  value={taskForm.deadline}
                  onChange={(e) => setTaskForm({ ...taskForm, deadline: e.target.value })}
                  className="w-full bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl px-3 py-2 text-xs text-gray-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500 font-medium"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-gray-700 dark:text-gray-300 uppercase tracking-wider">
                  Stage Sequence Order
                </label>
                <input
                  type="number"
                  min="1"
                  value={taskForm.stage_order}
                  onChange={(e) => setTaskForm({ ...taskForm, stage_order: Number(e.target.value) })}
                  className="w-full bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl px-3 py-2 text-xs text-gray-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500 font-medium"
                />
                <p className="text-[10px] text-gray-400">Position in workflow sequence</p>
              </div>
            </div>

            {/* Channel & Collection Part */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-gray-700 dark:text-gray-300 uppercase tracking-wider">
                  Channel Type
                </label>
                <select
                  value={taskForm.channel}
                  onChange={(e) => setTaskForm({ ...taskForm, channel: e.target.value })}
                  className="w-full bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl px-3 py-2 text-xs text-gray-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500 font-bold"
                >
                  {templateChannels.map((ch) => (
                    <option key={ch} value={ch}>
                      {ch}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-gray-700 dark:text-gray-300 uppercase tracking-wider">
                  Collection / Part
                </label>
                <input
                  type="text"
                  value={taskForm.collection_part}
                  onChange={(e) => setTaskForm({ ...taskForm, collection_part: e.target.value })}
                  placeholder={ticket?.collection || "e.g. Winter collection - Packaging"}
                  className="w-full bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl px-3 py-2 text-xs text-gray-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500 font-medium"
                />
              </div>
            </div>

            {/* Linked SKUs Selector */}
            {renderLinkedSkusPicker()}

            {/* Also Link This Task to Other NPD Tickets */}
            <div className="bg-blue-50/60 dark:bg-blue-950/20 border border-blue-200 dark:border-blue-900 rounded-xl p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-bold text-blue-900 dark:text-blue-200 uppercase tracking-wider flex items-center gap-1.5">
                  <Link2 size={13} className="text-blue-600" /> Also Add / Link to Other NPD Ticket(s)
                </label>
                {taskForm.also_link_to_ticket_ids.length > 0 && (
                  <span className="text-[10px] font-bold text-blue-700 bg-white dark:bg-gray-900 px-2 py-0.5 rounded-full border border-blue-200">
                    +{taskForm.also_link_to_ticket_ids.length} ticket(s)
                  </span>
                )}
              </div>
              <div className="relative">
                <Search size={12} className="absolute left-2.5 top-2.5 text-gray-400" />
                <input
                  type="text"
                  value={crossTicketSearch}
                  onChange={(e) => setCrossTicketSearch(e.target.value)}
                  placeholder="Search other NPD tickets by #id, name, collection, or SKU..."
                  className="w-full bg-white dark:bg-gray-900 border border-blue-200 dark:border-blue-800 rounded-lg pl-7 pr-2.5 py-1.5 text-[11px] outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div className="max-h-28 overflow-y-auto space-y-1">
                {otherTicketsForLinking.slice(0, 30).map((t: any) => {
                  const checked = taskForm.also_link_to_ticket_ids.includes(Number(t.id));
                  return (
                    <label
                      key={t.id}
                      className={`flex items-center gap-2 px-2 py-1 rounded-lg text-[11px] cursor-pointer transition-colors ${
                        checked
                          ? "bg-blue-100/80 dark:bg-blue-900/40 font-bold text-blue-900 dark:text-blue-100"
                          : "hover:bg-white dark:hover:bg-gray-900 text-gray-700 dark:text-gray-300"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setTaskForm((prev) => {
                            const tid = Number(t.id);
                            return {
                              ...prev,
                              also_link_to_ticket_ids: checked
                                ? prev.also_link_to_ticket_ids.filter((id) => id !== tid)
                                : [...prev.also_link_to_ticket_ids, tid],
                            };
                          })
                        }
                      />
                      <span className="font-mono font-bold text-blue-700 dark:text-blue-300">#{t.id}</span>
                      <span className="truncate flex-1">{t.project_name}</span>
                      {t.main_sku && (
                        <span className="text-[10px] text-gray-400 font-mono">{t.main_sku}</span>
                      )}
                    </label>
                  );
                })}
                {otherTicketsForLinking.length === 0 && (
                  <p className="text-[11px] text-gray-400 italic px-1">No matching other tickets found.</p>
                )}
              </div>
              {taskForm.also_link_to_ticket_ids.length > 0 && (
                <label className="flex items-center gap-2 text-[11px] font-semibold text-blue-800 dark:text-blue-300 pt-1 border-t border-blue-200/70 dark:border-blue-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={taskForm.sync_linked_status}
                    onChange={(e) =>
                      setTaskForm((prev) => ({ ...prev, sync_linked_status: e.target.checked }))
                    }
                  />
                  <span>Keep task Status &amp; Revised Deadline synced across linked tickets</span>
                </label>
              )}
            </div>

            {/* Two-Way Sync: Also Enable This Task in a Template */}
            {taskTemplates.length > 0 && (
              <div className="bg-purple-50/80 dark:bg-purple-950/30 border border-purple-200 dark:border-purple-900 rounded-xl p-3 space-y-2">
                <label className="flex items-center gap-2 text-xs font-bold text-purple-900 dark:text-purple-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={taskForm.sync_to_template}
                    onChange={(e) =>
                      setTaskForm({ ...taskForm, sync_to_template: e.target.checked })
                    }
                  />
                  <Layers size={14} className="text-purple-600" />
                  <span>Also enable / save this new task into an NPD Task Template</span>
                </label>
                {taskForm.sync_to_template && (
                  <select
                    value={taskForm.sync_template_id}
                    onChange={(e) =>
                      setTaskForm({ ...taskForm, sync_template_id: e.target.value })
                    }
                    className="w-full bg-white dark:bg-gray-900 border border-purple-300 dark:border-purple-800 rounded-lg px-3 py-1.5 text-xs outline-none font-bold"
                  >
                    <option value="">Select Template to update...</option>
                    {taskTemplates.map((tpl: any) => (
                      <option key={tpl.id} value={tpl.id}>
                        {appliedTemplateIds.includes(tpl.id) ? "★ [Applied] " : ""}
                        {tpl.name} ({tpl.channel || "General"})
                      </option>
                    ))}
                  </select>
                )}
              </div>
            )}

            {/* Reference Images Section */}
            <div className="space-y-2.5 pt-3 border-t border-gray-100 dark:border-gray-800">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-gray-700 dark:text-gray-300 uppercase tracking-wider flex items-center gap-1.5">
                  <ImageIcon size={14} className="text-purple-500" /> Reference Images
                </label>
                <span className="text-[11px] font-bold text-purple-600 dark:text-purple-400 bg-purple-50 dark:bg-purple-950/40 px-2 py-0.5 rounded-full border border-purple-200 dark:border-purple-800">
                  {taskForm.reference_images?.length || 0} image(s)
                </span>
              </div>

              {/* Upload Dropzone */}
              <div className="border-2 border-dashed border-gray-200 dark:border-gray-700 hover:border-blue-400 dark:hover:border-blue-600 rounded-2xl p-4 bg-gray-50/50 dark:bg-gray-800/20 text-center transition-all">
                <div className="flex flex-col items-center justify-center gap-1.5">
                  <ImageIcon size={22} className="text-blue-500 opacity-80" />
                  <p className="text-xs font-bold text-gray-700 dark:text-gray-300">
                    Upload design sketches, techpack samples, or visual references
                  </p>
                  <label className="cursor-pointer inline-flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white px-3.5 py-1.5 rounded-xl text-xs font-bold shadow-md shadow-blue-500/20 active:scale-95 transition-all mt-1">
                    <Upload size={13} />
                    <span>{isUploadingTaskImages ? "Uploading..." : "Attach Reference Images"}</span>
                    <input
                      type="file"
                      multiple
                      accept="image/*"
                      className="hidden"
                      onChange={handleUploadTaskImages}
                      disabled={isUploadingTaskImages}
                    />
                  </label>
                </div>
              </div>

              {/* Attached Thumbnails Preview Grid */}
              {taskForm.reference_images && taskForm.reference_images.length > 0 && (
                <div className="flex items-center gap-2 flex-wrap pt-1 max-h-36 overflow-y-auto p-2 bg-gray-50 dark:bg-gray-800/40 rounded-xl border border-gray-200 dark:border-gray-700">
                  {taskForm.reference_images.map((img: any, idx: number) => {
                    const imgUrl = typeof img === "string" ? img : img?.url;
                    const imgName = typeof img === "string" ? `Image ${idx + 1}` : (img?.name || `Image ${idx + 1}`);
                    return (
                      <div
                        key={idx}
                        className="relative group w-16 h-16 rounded-xl overflow-hidden border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 shrink-0 shadow-xs"
                      >
                        <img
                          src={imgUrl}
                          alt={imgName}
                          className="w-full h-full object-cover cursor-pointer hover:scale-105 transition-transform"
                          onClick={() => setActivePreviewImage({ url: imgUrl, name: imgName })}
                          title="Click to view full preview"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            setTaskForm((prev) => ({
                              ...prev,
                              reference_images: prev.reference_images.filter((_, i) => i !== idx),
                            }));
                          }}
                          className="absolute top-1 right-1 bg-rose-600 hover:bg-rose-700 text-white rounded-full p-1 opacity-90 hover:opacity-100 shadow-md transition-all"
                          title="Remove image"
                        >
                          <XCircle size={12} />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

          </form>

          <DialogFooter className="px-6 py-3.5 border-t border-gray-100 dark:border-gray-800 bg-gray-50/80 dark:bg-gray-900/90 shrink-0 flex items-center justify-end gap-2">
            <button
              type="button"
              disabled={isSavingTask}
              onClick={() => setIsCreateTaskOpen(false)}
              className="px-4 py-2 border border-gray-200 dark:border-gray-700 rounded-xl text-xs font-bold text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 transition-all disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="create-npd-task-form"
              disabled={isUploadingTaskImages || isSavingTask}
              className="flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white px-5 py-2 rounded-xl text-xs font-bold shadow-md shadow-blue-500/20 active:scale-95 transition-all"
            >
              {isSavingTask ? (
                <>
                  <RefreshCcw size={14} className="animate-spin" />
                  <span>Saving & Assigning...</span>
                </>
              ) : (
                <>
                  <Plus size={14} />
                  <span>Save & Assign Task</span>
                </>
              )}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── EDIT TASK MODAL ── */}
      <Dialog open={isEditTaskOpen} onOpenChange={setIsEditTaskOpen}>
        <DialogContent
          style={{ display: "flex", flexDirection: "column", maxHeight: "88vh" }}
          className="sm:max-w-[600px] max-h-[88vh] !flex !flex-col gap-0 p-0 overflow-hidden border-gray-200 dark:border-gray-800 shadow-2xl"
        >
          <div className="bg-gradient-to-r from-blue-600 via-indigo-600 to-violet-600 px-6 py-4 text-white shrink-0">
            <div className="flex items-center gap-2.5 pr-6">
              <div className="w-9 h-9 rounded-xl bg-white/15 backdrop-blur-xs flex items-center justify-center border border-white/20">
                <Edit3 size={18} className="text-white" />
              </div>
              <div>
                <h3 className="text-base font-black tracking-tight text-white">Edit NPD Task Details</h3>
                <p className="text-[11px] text-blue-100 font-medium">Update assignment, deadlines, status, or reference images</p>
              </div>
            </div>
          </div>

          <form
            id="edit-npd-task-form"
            onSubmit={handleSaveEditTask}
            className="flex-1 min-h-0 overflow-y-auto p-6 space-y-4"
          >
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-gray-700 dark:text-gray-300 uppercase tracking-wider">
                Task Title / Description *
              </label>
              <input
                type="text"
                required
                value={taskForm.task_details}
                onChange={(e) => setTaskForm({ ...taskForm, task_details: e.target.value })}
                placeholder="e.g. Fabric Sourcing, Pattern Making, Fit Sample Review"
                className="w-full bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl px-3.5 py-2.5 text-sm text-gray-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500 font-medium"
              />
            </div>

            {/* Task Type / Department Selection */}
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-gray-700 dark:text-gray-300 uppercase tracking-wider flex items-center justify-between">
                <span>Task Department / Type *</span>
                <span className="text-[10px] text-gray-400 font-normal">Categorizes workflow in NPD</span>
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {TASK_TYPES.map((t) => (
                  <button
                    key={t.value}
                    type="button"
                    onClick={() => setTaskForm({ ...taskForm, task_type: t.value })}
                    className={`flex items-center justify-center gap-1.5 px-2 py-2 rounded-xl text-xs font-bold border transition-all ${
                      taskForm.task_type === t.value
                        ? `${t.color} ring-2 ring-blue-500 shadow-xs font-black`
                        : "bg-gray-50 dark:bg-gray-800 border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700"
                    }`}
                  >
                    <span>{t.icon}</span>
                    <span>{t.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-gray-700 dark:text-gray-300 uppercase tracking-wider">
                Assignee / Task Owner *
              </label>
              <Combobox
                options={userOptions}
                value={taskForm.owner_id}
                onChange={(val) => setTaskForm({ ...taskForm, owner_id: val })}
                placeholder="Search & select assignee..."
                searchPlaceholder="Type name or email..."
                emptyMessage="No matching users found."
                widthClass="w-full"
                className="rounded-xl bg-gray-50 dark:bg-gray-800 border-gray-200 dark:border-gray-700 text-sm h-10 font-medium"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-gray-700 dark:text-gray-300 uppercase tracking-wider">
                  Target Deadline
                </label>
                <input
                  type="date"
                  value={taskForm.deadline}
                  onChange={(e) => setTaskForm({ ...taskForm, deadline: e.target.value })}
                  className="w-full bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl px-3 py-2 text-xs text-gray-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500 font-medium"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-gray-700 dark:text-gray-300 uppercase tracking-wider">
                  Revised Deadline
                </label>
                <input
                  type="date"
                  value={taskForm.revised_deadline}
                  onChange={(e) => setTaskForm({ ...taskForm, revised_deadline: e.target.value })}
                  className="w-full bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl px-3 py-2 text-xs text-gray-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500 font-medium"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-gray-700 dark:text-gray-300 uppercase tracking-wider">
                  Channel Type
                </label>
                <select
                  value={taskForm.channel}
                  onChange={(e) => setTaskForm({ ...taskForm, channel: e.target.value })}
                  className="w-full bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl px-3 py-2 text-xs text-gray-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500 font-bold"
                >
                  {templateChannels.map((ch) => (
                    <option key={ch} value={ch}>
                      {ch}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-gray-700 dark:text-gray-300 uppercase tracking-wider">
                  Collection / Part
                </label>
                <input
                  type="text"
                  value={taskForm.collection_part}
                  onChange={(e) => setTaskForm({ ...taskForm, collection_part: e.target.value })}
                  placeholder="Collection / Part"
                  className="w-full bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl px-3 py-2 text-xs text-gray-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500 font-medium"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-gray-700 dark:text-gray-300 uppercase tracking-wider">
                Current Status
              </label>
              <select
                value={taskForm.status}
                onChange={(e) => setTaskForm({ ...taskForm, status: e.target.value })}
                className="w-full bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl px-3 py-2.5 text-xs text-gray-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500 font-bold"
              >
                <option value="Pending">⏳ Pending</option>
                <option value="In Progress">⚡ In Progress</option>
                <option value="Completed">✅ Completed</option>
                <option value="Overdue">🚨 Overdue / Escalated</option>
                <option value="On Hold">⏸️ On Hold</option>
              </select>
            </div>

            {/* Linked SKUs Selector in Edit Modal */}
            {renderLinkedSkusPicker()}

            {/* Reference Images in Edit Modal */}
            <div className="space-y-2.5 pt-3 border-t border-gray-100 dark:border-gray-800">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-gray-700 dark:text-gray-300 uppercase tracking-wider flex items-center gap-1.5">
                  <ImageIcon size={14} className="text-purple-500" /> Reference Images
                </label>
                <span className="text-[11px] font-bold text-purple-600 dark:text-purple-400 bg-purple-50 dark:bg-purple-950/40 px-2 py-0.5 rounded-full border border-purple-200 dark:border-purple-800">
                  {taskForm.reference_images?.length || 0} image(s) attached
                </span>
              </div>

              {/* Upload Dropzone */}
              <div className="border-2 border-dashed border-gray-200 dark:border-gray-700 hover:border-blue-400 dark:hover:border-blue-600 rounded-2xl p-3.5 bg-gray-50/50 dark:bg-gray-800/20 text-center transition-all">
                <div className="flex items-center justify-center gap-3">
                  <p className="text-xs text-gray-600 dark:text-gray-400 font-medium">
                    Upload additional design or sample reference images
                  </p>
                  <label className="cursor-pointer inline-flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white px-3 py-1.5 rounded-xl text-xs font-bold shadow-xs active:scale-95 transition-all">
                    <Upload size={13} />
                    <span>{isUploadingTaskImages ? "Uploading..." : "Attach Images"}</span>
                    <input
                      type="file"
                      multiple
                      accept="image/*"
                      className="hidden"
                      onChange={handleUploadTaskImages}
                      disabled={isUploadingTaskImages}
                    />
                  </label>
                </div>
              </div>

              {taskForm.reference_images && taskForm.reference_images.length > 0 && (
                <div className="flex items-center gap-2 flex-wrap pt-1 max-h-36 overflow-y-auto p-2 bg-gray-50 dark:bg-gray-800/40 rounded-xl border border-gray-200 dark:border-gray-700">
                  {taskForm.reference_images.map((img: any, idx: number) => {
                    const imgUrl = typeof img === "string" ? img : img?.url;
                    const imgName = typeof img === "string" ? `Image ${idx + 1}` : (img?.name || `Image ${idx + 1}`);
                    return (
                      <div
                        key={idx}
                        className="relative group w-16 h-16 rounded-xl overflow-hidden border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 shrink-0 shadow-xs"
                      >
                        <img
                          src={imgUrl}
                          alt={imgName}
                          className="w-full h-full object-cover cursor-pointer hover:scale-105 transition-transform"
                          onClick={() => setActivePreviewImage({ url: imgUrl, name: imgName })}
                          title="Click to view full preview"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            setTaskForm((prev) => ({
                              ...prev,
                              reference_images: prev.reference_images.filter((_, i) => i !== idx),
                            }));
                          }}
                          className="absolute top-1 right-1 bg-rose-600 hover:bg-rose-700 text-white rounded-full p-1 opacity-90 hover:opacity-100 shadow-md transition-all"
                          title="Remove image"
                        >
                          <XCircle size={12} />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

          </form>

          <DialogFooter className="px-6 py-3.5 border-t border-gray-100 dark:border-gray-800 bg-gray-50/80 dark:bg-gray-900/90 shrink-0 flex items-center justify-end gap-2">
            <button
              type="button"
              disabled={isSavingTask}
              onClick={() => setIsEditTaskOpen(false)}
              className="px-4 py-2 border border-gray-200 dark:border-gray-700 rounded-xl text-xs font-bold text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 transition-all disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="edit-npd-task-form"
              disabled={isUploadingTaskImages || isSavingTask}
              className="flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white px-5 py-2 rounded-xl text-xs font-bold shadow-md shadow-blue-500/20 active:scale-95 transition-all disabled:opacity-60"
            >
              {isSavingTask ? (
                <>
                  <RefreshCcw size={14} className="animate-spin" />
                  <span>Saving...</span>
                </>
              ) : (
                <>
                  <Save size={14} />
                  <span>Save Changes</span>
                </>
              )}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── IMAGE LIGHTBOX / PREVIEW MODAL ── */}
      {activePreviewImage && (
        <Dialog open={!!activePreviewImage} onOpenChange={() => setActivePreviewImage(null)}>
          <DialogContent className="sm:max-w-[700px] p-4 overflow-hidden">
            <DialogHeader>
              <DialogTitle className="text-sm font-bold text-gray-800 dark:text-gray-100 truncate">
                {activePreviewImage.name || "Task Reference Image"}
              </DialogTitle>
            </DialogHeader>
            <div className="relative flex items-center justify-center max-h-[72vh] overflow-auto bg-black/5 dark:bg-black/40 rounded-xl p-2 my-2">
              <img
                src={activePreviewImage.url}
                alt={activePreviewImage.name || "Reference preview"}
                className="max-h-[68vh] w-auto object-contain rounded-lg shadow-md"
              />
            </div>
            <div className="flex justify-between items-center pt-2 border-t border-gray-100 dark:border-gray-800">
              <a
                href={activePreviewImage.url}
                target="_blank"
                rel="noreferrer"
                className="text-xs text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1 font-semibold"
              >
                <ExternalLink size={13} /> Open Original in New Tab
              </a>
              <button
                onClick={() => setActivePreviewImage(null)}
                className="px-4 py-1.5 bg-gray-100 hover:bg-gray-200 dark:bg-gray-800 dark:hover:bg-gray-700 text-xs font-bold rounded-lg transition-colors"
              >
                Close
              </button>
            </div>
          </DialogContent>
        </Dialog>
      )}

      {/* ── TASK REMARKS MODAL ── */}
      <Dialog open={isRemarksOpen} onOpenChange={setIsRemarksOpen}>
        <DialogContent className="sm:max-w-[560px]">
          <DialogHeader>
            <DialogTitle className="text-base font-black flex items-center gap-2">
              <MessageSquare size={16} className="text-purple-600" />
              Remarks History &bull; {selectedTask?.task_details}
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4 pt-2">
            {/* Remarks Timeline */}
            <div className="max-h-[300px] overflow-y-auto space-y-3 p-1">
              {selectedTask?.remarks && selectedTask.remarks.length > 0 ? (
                selectedTask.remarks.map((r: any) => (
                  <div key={r.id} className="p-3 bg-gray-50 dark:bg-gray-800/60 rounded-xl border border-gray-150 dark:border-gray-700 space-y-1">
                    <div className="flex items-center justify-between text-[10px] text-gray-400">
                      <span className="font-bold text-gray-700 dark:text-gray-300">{r.user_name || r.user_email}</span>
                      <span>{formatDateGlobal(r.created_at)}</span>
                    </div>
                    <p className="text-xs text-gray-800 dark:text-gray-200 whitespace-pre-wrap">{r.remark}</p>
                  </div>
                ))
              ) : (
                <p className="text-center py-6 text-xs text-gray-400 italic">No remarks recorded yet for this task.</p>
              )}
            </div>

            {/* Add Remark Form */}
            <form onSubmit={handleAddRemark} className="space-y-2 pt-2 border-t border-gray-100 dark:border-gray-800">
              <textarea
                required
                rows={2}
                value={newRemarkText}
                onChange={(e) => setNewRemarkText(e.target.value)}
                placeholder="Write an update, progress remark, or blocker..."
                className="w-full bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl p-3 text-xs text-gray-900 dark:text-white outline-none focus:ring-2 focus:ring-purple-500 resize-none"
              />
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={isSubmittingRemark || !newRemarkText.trim()}
                  className="flex items-center gap-1.5 bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-white px-4 py-2 rounded-xl text-xs font-bold transition-all shadow-md shadow-purple-500/20 active:scale-95"
                >
                  <Send size={13} /> {isSubmittingRemark ? "Posting..." : "Post Remark"}
                </button>
              </div>
            </form>
          </div>
        </DialogContent>
      </Dialog>

      {/* ── MEDIA LIGHTBOX PREVIEW MODAL ── */}
      <Dialog open={!!previewMedia} onOpenChange={(open) => !open && setPreviewMedia(null)}>
        <DialogContent className="max-w-4xl p-2 bg-black/95 border-gray-800 text-white overflow-hidden">
          <div className="flex items-center justify-between p-3 border-b border-gray-800">
            <span className="text-xs font-bold truncate max-w-[80%]">{previewMedia?.name}</span>
            <div className="flex items-center gap-2">
              {previewMedia?.url && (
                <a
                  href={previewMedia.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-1.5 rounded-lg bg-gray-800 hover:bg-gray-700 text-white transition-all text-xs flex items-center gap-1"
                >
                  <ExternalLink size={13} /> Open Original
                </a>
              )}
            </div>
          </div>
          <div className="flex items-center justify-center p-4 max-h-[75vh] overflow-auto">
            {previewMedia?.isVideo ? (
              <video src={previewMedia.url} controls autoPlay className="max-h-[70vh] max-w-full rounded-lg" />
            ) : (
              <img
                src={previewMedia?.url}
                alt={previewMedia?.name}
                className="max-h-[70vh] max-w-full object-contain rounded-lg"
              />
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* ── TASK STATUS REMINDER CONFIRMATION DIALOG ── */}
      <Dialog open={isReminderDialogOpen} onOpenChange={setIsReminderDialogOpen}>
        <DialogContent className="max-w-xl p-6 bg-white dark:bg-gray-900 border-gray-200 dark:border-gray-800 rounded-2xl shadow-xl">
          <DialogHeader className="space-y-2">
            <div className="flex items-center gap-2">
              <div className="w-9 h-9 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
                <Mail size={18} />
              </div>
              <div>
                <DialogTitle className="text-base font-black text-gray-900 dark:text-white">
                  Send Task Status Reminders
                </DialogTitle>
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  NPD Ticket #{ticket.id} &bull; {ticket.project_name}
                </p>
              </div>
            </div>
          </DialogHeader>

          <div className="space-y-4 my-2 text-xs">
            {/* Notice Banner */}
            <div className="p-3.5 bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-900/50 rounded-xl space-y-1.5">
              <p className="font-bold text-indigo-900 dark:text-indigo-300">
                Consolidated 1 Email per Task Owner:
              </p>
              <ul className="list-disc list-inside text-indigo-800 dark:text-indigo-400 space-y-0.5 text-[11px]">
                <li>Shows each owner's pending tasks, deadline, and current status.</li>
                <li>Directs owners to mark completed in the portal if done, or reply with delay reasons.</li>
              </ul>
            </div>

            {/* Recipients List */}
            <div>
              <div className="flex items-center justify-between pb-2 border-b border-gray-100 dark:border-gray-800">
                <span className="font-bold uppercase text-[10px] text-gray-400 tracking-wider">
                  Target Recipients ({ownersWithPendingTasks.length} Owner{ownersWithPendingTasks.length === 1 ? "" : "s"})
                </span>
                <span className="font-bold text-[11px] text-gray-700 dark:text-gray-300">
                  {pendingTasks.length} Pending Task{pendingTasks.length === 1 ? "" : "s"}
                </span>
              </div>

              {ownersWithPendingTasks.length > 0 ? (
                <div className="max-h-56 overflow-y-auto divide-y divide-gray-100 dark:divide-gray-800 mt-2">
                  {ownersWithPendingTasks.map((owner) => (
                    <div key={owner.id} className="py-2.5 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-7 h-7 rounded-full bg-purple-100 dark:bg-purple-950 text-purple-700 dark:text-purple-300 font-bold text-[11px] flex items-center justify-center shrink-0">
                          {owner.name.charAt(0).toUpperCase()}
                        </div>
                        <div className="truncate">
                          <p className="font-bold text-gray-900 dark:text-white truncate">{owner.name}</p>
                          <p className="text-[11px] text-gray-400 truncate">{owner.email || "No email"}</p>
                        </div>
                      </div>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200 shrink-0">
                        {owner.taskCount} task{owner.taskCount === 1 ? "" : "s"}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="py-8 text-center text-gray-400">
                  <CheckCircle size={28} className="mx-auto mb-1.5 text-emerald-500 opacity-60" />
                  <p className="font-bold text-xs text-gray-700 dark:text-gray-300">No Pending Tasks</p>
                  <p className="text-[11px] text-gray-400">All tasks in this ticket have been completed.</p>
                </div>
              )}
            </div>
          </div>

          <DialogFooter className="flex items-center justify-end gap-2 pt-3 border-t border-gray-100 dark:border-gray-800">
            <button
              type="button"
              onClick={() => setIsReminderDialogOpen(false)}
              disabled={isSendingReminders}
              className="px-4 py-2 rounded-xl text-xs font-bold border border-gray-200 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-300 transition-all"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSendReminders}
              disabled={isSendingReminders || ownersWithPendingTasks.length === 0}
              className="flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white px-4 py-2 rounded-xl text-xs font-bold transition-all shadow-md shadow-indigo-500/20 active:scale-95"
            >
              <Mail size={14} />
              {isSendingReminders ? "Sending Reminders..." : "Send Reminder Emails"}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {/* ── APPLY TASK TEMPLATE MODAL ── */}
      <ApplyTaskTemplateModal
        open={isApplyTemplateOpen}
        onOpenChange={setIsApplyTemplateOpen}
        templates={taskTemplates}
        channels={templateChannels}
        appliedTemplateIds={appliedTemplateIds}
        ticketDeadline={ticket?.deadline}
        isSubmitting={isApplyingTemplate}
        onApply={handleApplyTaskTemplate}
      />

      {/* ── EXCEL BULK UPLOAD TASKS MODAL ── */}
      <NpdTaskExcelImportModal
        open={isExcelImportOpen}
        onOpenChange={setIsExcelImportOpen}
        mode="ticket"
        users={(templateMeta?.users || []).length ? templateMeta!.users : usersList.map((u: any) => ({ id: Number(u.id), name: u.name || u.email, email: u.email || "" }))}
        channels={templateChannels}
        defaultCollection={ticket?.collection || "Winter collection 2026-27"}
        defaultOwnerId={ticket?.owner_id}
        availableTemplates={taskTemplates}
        isSubmitting={isExcelImporting}
        onConfirmImport={handleExcelImportTasks}
      />

      {/* ── ENABLE EXISTING TASK IN TEMPLATE MODAL ── */}
      <Dialog
        open={Boolean(pushToTemplateTask)}
        onOpenChange={(val) => !val && setPushToTemplateTask(null)}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base font-black">
              <Layers size={18} className="text-purple-600" />
              Enable Task in NPD Template
            </DialogTitle>
            <DialogDescription className="text-xs">
              Add <b>"{pushToTemplateTask?.task_details}"</b> into a reusable template so future NPD tickets include it automatically.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2 text-xs">
            <select
              value={pushTargetTemplateId}
              onChange={(e) => setPushTargetTemplateId(e.target.value)}
              className="w-full bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl px-3 py-2 text-xs font-bold outline-none"
            >
              <option value="">Select Template...</option>
              {taskTemplates.map((tpl: any) => (
                <option key={tpl.id} value={tpl.id}>
                  {appliedTemplateIds.includes(tpl.id) ? "★ [Applied] " : ""}
                  {tpl.name} ({tpl.channel || "General"})
                </option>
              ))}
            </select>
          </div>
          <DialogFooter className="gap-2">
            <button
              type="button"
              onClick={() => setPushToTemplateTask(null)}
              className="px-4 py-2 border border-gray-200 rounded-xl text-xs font-bold"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!pushTargetTemplateId || isPushingToTemplate}
              onClick={handleConfirmPushToTemplate}
              className="px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-bold disabled:opacity-40"
            >
              {isPushingToTemplate ? "Adding..." : "Add to Template"}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── LINK TASKS FROM ANOTHER TICKET MODAL ── */}
      <LinkTasksAcrossTicketsModal
        open={isLinkFromTicketOpen}
        onOpenChange={setIsLinkFromTicketOpen}
        mode="from_ticket"
        currentTicketId={ticketId}
        currentTicketName={ticket?.project_name}
        onCompleted={() => {
          refetchTasks();
        }}
      />

      {/* ── LINK EXISTING TASK TO OTHER TICKETS MODAL ── */}
      <LinkTasksAcrossTicketsModal
        open={Boolean(linkToTicketsTask)}
        onOpenChange={(val) => !val && setLinkToTicketsTask(null)}
        mode="to_tickets"
        currentTicketId={ticketId}
        currentTicketName={ticket?.project_name}
        sourceTask={linkToTicketsTask}
        onCompleted={() => {
          refetchTasks();
        }}
      />
    </div>
  );
}

