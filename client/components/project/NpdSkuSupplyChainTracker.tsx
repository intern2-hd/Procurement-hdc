"use client";

import React, { useState, useMemo } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Package,
  Boxes,
  Truck,
  Calendar,
  Clock,
  CheckCircle2,
  AlertTriangle,
  Layers,
  Search,
  RefreshCw,
  ExternalLink,
  FileText,
  ChevronDown,
  ChevronRight,
  Info,
  Sparkles,
  Factory,
  Warehouse,
  Clock3,
  ShieldAlert,
  Eye,
  Check,
  XCircle,
  Filter,
  Plus,
  Trash2,
  Link2,
} from "lucide-react";
import { NpdTicketServices } from "@/middleware/services/project-house/NpdTicketServices";
import { ProductsService } from "@/middleware/services/product-master/ProductsService";
import { Combobox } from "@/components/ui/combobox";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import SendSkusToProductionTicketModal, {
  ProductionPushSkuItem,
} from "@/components/project/SendSkusToProductionTicketModal";

export interface SkuSupplyChainItem {
  product_id: number | null;
  sku: string;
  name: string;
  type: string;
  is_parent: boolean;
  parent_sku?: string | null;
  bom_qty: number;
  uom: string;
  image_url?: string | null;
  available_stock: number;
  min_stock: number;
  stock_status: "In Stock" | "Low Stock" | "Out of Stock" | "Costing Only";
  channel?: string | null;
  source?: string;
  is_costing_only?: boolean;
  costing_qty?: number;
  vendor_name?: string;
  unit_rate?: number;

  // PR
  has_pr: boolean;
  latest_pr_id?: number | null;
  latest_pr_status?: string;
  latest_pr_date?: string | null;
  total_pr_qty?: number;
  prs: Array<{
    pr_id: number;
    date: string | null;
    qty: number;
    delivery_date: string | null;
    status: string;
    is_priority: boolean;
    remarks: string;
    location: string;
    rfq_id?: number | null;
    mr_id?: number | null;
    po_number?: string | null;
  }>;

  // PO & Delivery Timeline
  has_po: boolean;
  latest_po_number?: string | null;
  latest_po_vendor?: string | null;
  latest_po_status?: string;
  latest_delivery_date?: string | null;
  pos: Array<{
    po_number: string;
    mr_id?: number | null;
    pr_ids?: number[];
    rfq_ids?: number[];
    vendor: string;
    po_date: string | null;
    po_released_date?: string | null;
    is_released?: boolean;
    promised_qty: number;
    received_qty?: number;
    original_promised_dispatch_date: string | null;
    latest_delivery_date: string | null;
    status: string;
    schedules: Array<{
      part_no: number;
      delivery_label?: string | null;
      planned_qty: number;
      dispatch_qty: number;
      received_qty: number;
      pending_qty: number;
      planned_dispatch_date: string | null;
      receiving_date: string | null;
      actual_dispatch_date?: string | null;
      awb?: string;
      gate_entry_no?: string | null;
      status: string;
      delay_days: number;
    }>;
    receipts?: Array<{
      ge_no: string;
      ge_date: string | null;
      ge_status?: string;
      received_qty: number | null;
      grn_number: string | null;
      grn_date: string | null;
      pb_number: string | null;
      pb_date: string | null;
    }>;
  }>;

  // Production / Inventory Tickets
  has_production_ticket: boolean;
  latest_production_ticket_id?: number | null;
  latest_production_status?: string;
  latest_production_type?: string | null;
  production_tickets: Array<{
    ticket_id: number;
    project_name: string;
    ticket_type: string;
    assigned_department: string;
    status: string;
    allocated_qty: number;
    completion_qty: number;
    deadline_date: string | null;
    location: string;
  }>;

  bom_components?: SkuSupplyChainItem[];
  packaging_materials?: SkuSupplyChainItem[];
}

export interface TaskSkuSelection {
  product_id?: number | null;
  sku: string;
  name: string;
  type?: string | null;
}

interface NpdSkuSupplyChainTrackerProps {
  ticketId: number;
  ticketName?: string;
  ticketDeadline?: string | null;
  ticketOwnerId?: number | null;
  className?: string;
  onCreateTaskForSkus?: (skus: TaskSkuSelection[]) => void;
}

export default function NpdSkuSupplyChainTracker({
  ticketId,
  ticketName,
  ticketDeadline,
  ticketOwnerId,
  className = "",
  onCreateTaskForSkus,
}: NpdSkuSupplyChainTrackerProps) {
  const queryClient = useQueryClient();

  const [searchQuery, setSearchQuery] = useState("");
  const [filterMode, setFilterMode] = useState<"all" | "in_stock" | "pr_raised" | "po_active" | "delayed">("all");
  const [expandedParents, setExpandedParents] = useState<Record<string, boolean>>({});
  const [expandedComponents, setExpandedComponents] = useState<Record<string, boolean>>({});
  const [selectedDetailItem, setSelectedDetailItem] = useState<SkuSupplyChainItem | null>(null);
  const [activeDetailTab, setActiveDetailTab] = useState<"procurement" | "production" | "inventory">("procurement");

  // State for Linking SKU Modal
  const [isLinkSkuOpen, setIsLinkSkuOpen] = useState(false);
  const [selectedProductId, setSelectedProductId] = useState("");
  const [linkBomComponents, setLinkBomComponents] = useState(true);
  const [isSubmittingLink, setIsSubmittingLink] = useState(false);

  // Multi-select SKUs to create NPD task or send to Production/Inventory ticket
  const [selectedSkusForTask, setSelectedSkusForTask] = useState<TaskSkuSelection[]>([]);
  const [prodPushSkus, setProdPushSkus] = useState<ProductionPushSkuItem[] | null>(null);
  const [prodPushMode, setProdPushMode] = useState<"add_to_existing" | "create_new">("add_to_existing");

  const openPushToProductionModal = (
    items: Array<{ product_id?: number | null; sku: string; name?: string; uom?: string; bom_qty?: number }>,
    mode: "add_to_existing" | "create_new" = "add_to_existing"
  ) => {
    const valid = items
      .filter((i) => Number(i.product_id) > 0)
      .map((i) => ({
        product_id: Number(i.product_id),
        sku: i.sku,
        name: i.name || "",
        uom: i.uom || "PCS",
        qty: i.bom_qty && i.bom_qty >= 1 ? Math.ceil(i.bom_qty) : 1,
      }));
    if (valid.length === 0) {
      toast.error("Only Product Master SKUs (with a linked Product ID) can be added to a Production/Inventory ticket.");
      return;
    }
    setProdPushMode(mode);
    setProdPushSkus(valid);
  };

  const isSkuSelectedForTask = (skuCode: string) =>
    selectedSkusForTask.some((s) => s.sku === skuCode);

  const toggleSelectSkuForTask = (item: {
    product_id?: number | null;
    sku: string;
    name?: string;
    type?: string | null;
  }) => {
    const code = String(item.sku || "").trim();
    if (!code) return;
    setSelectedSkusForTask((prev) => {
      if (prev.some((s) => s.sku === code)) {
        return prev.filter((s) => s.sku !== code);
      }
      return [
        ...prev,
        {
          product_id: item.product_id ?? null,
          sku: code,
          name: item.name || "",
          type: item.type || null,
        },
      ];
    });
  };

  const handleTriggerCreateTaskForSelected = () => {
    if (!onCreateTaskForSkus || selectedSkusForTask.length === 0) return;
    onCreateTaskForSkus(selectedSkusForTask);
  };

  // Fetch supply chain status for linked SKUs
  const {
    data: supplyChainRes,
    isLoading,
    isRefetching,
    refetch,
    isError,
    error,
  } = useQuery({
    queryKey: ["npd-skus-supply-chain-status", ticketId],
    queryFn: async () => {
      const res = await NpdTicketServices.getNpdSkusSupplyChainStatus(ticketId);
      return res?.data ?? res;
    },
    enabled: !!ticketId,
    staleTime: 1000 * 30, // 30 seconds
  });

  // Fetch all products for linking combobox
  const { data: allProducts = [], isLoading: isLoadingAllProducts } = useQuery({
    queryKey: ["all-products-for-npd-link"],
    queryFn: async () => {
      try {
        const res = await ProductsService.getAllProducts();
        return Array.isArray(res) ? res : [];
      } catch (err) {
        console.error("Failed to load products for link dialog:", err);
        return [];
      }
    },
    enabled: isLinkSkuOpen,
  });

  const productOptions = useMemo(() => {
    return allProducts.map((p: any) => {
      const isAlreadyLinked = p.npd_ticket_id === Number(ticketId);
      const tag = isAlreadyLinked ? `(Already Linked #${ticketId}) ` : "";
      return {
        value: String(p.id),
        label: `${tag}${p.sku || ""} | ${p.name || ""} [${p.type || "FG"}]`.trim(),
      };
    });
  }, [allProducts, ticketId]);

  const selectedProductObj = useMemo(() => {
    if (!selectedProductId) return null;
    return allProducts.find((p: any) => String(p.id) === String(selectedProductId)) || null;
  }, [allProducts, selectedProductId]);

  const handleLinkSku = async () => {
    if (!selectedProductId) {
      toast.error("Please search and select a SKU to link");
      return;
    }
    setIsSubmittingLink(true);
    try {
      const res = await NpdTicketServices.linkSkuToTicket(ticketId, {
        product_id: Number(selectedProductId),
        link_bom_components: linkBomComponents,
      });
      toast.success(res?.message || "SKU linked to NPD Ticket successfully!");
      setIsLinkSkuOpen(false);
      setSelectedProductId("");
      // Invalidate queries to refresh table and costing
      queryClient.invalidateQueries({ queryKey: ["npd-skus-supply-chain-status", ticketId] });
      queryClient.invalidateQueries({ queryKey: ["npd-ticket-products", ticketId] });
      queryClient.invalidateQueries({ queryKey: ["all-products-for-costing-dropdown"] });
      refetch();
    } catch (err: any) {
      toast.error(err?.message || "Failed to link SKU to NPD ticket");
    } finally {
      setIsSubmittingLink(false);
    }
  };

  const handleUnlinkSku = async (productId: number, skuCode: string) => {
    if (!confirm(`Are you sure you want to unlink ${skuCode} from NPD Ticket #${ticketId}?`)) return;
    try {
      const res = await NpdTicketServices.unlinkSkuFromTicket(ticketId, {
        product_id: productId,
        unlink_bom_components: false,
      });
      toast.success(res?.message || "SKU unlinked successfully");
      queryClient.invalidateQueries({ queryKey: ["npd-skus-supply-chain-status", ticketId] });
      queryClient.invalidateQueries({ queryKey: ["npd-ticket-products", ticketId] });
      refetch();
    } catch (err: any) {
      toast.error(err?.message || "Failed to unlink SKU");
    }
  };

  const summary = supplyChainRes?.summary ?? {
    total_skus: 0,
    parent_skus_count: 0,
    bom_components_count: 0,
    packaging_count: 0,
    pr_raised_count: 0,
    po_raised_count: 0,
    in_stock_count: 0,
    production_tickets_count: 0,
    procurement_readiness_pct: 0,
    inventory_coverage_pct: 0,
  };

  const rawItems: SkuSupplyChainItem[] = supplyChainRes?.items ?? [];
  const rawPackagingItems: SkuSupplyChainItem[] = supplyChainRes?.packaging_items ?? [];

  // Initialize all parents and sub-components as expanded by default on first load
  React.useEffect(() => {
    if (rawItems.length > 0) {
      setExpandedParents((prev) => {
        const next = { ...prev };
        rawItems.forEach((item) => {
          const key = String(item.product_id || item.sku);
          if (next[key] === undefined) {
            next[key] = true; // default expanded
          }
        });
        return next;
      });

      setExpandedComponents((prev) => {
        const next = { ...prev };
        rawItems.forEach((parent) => {
          (parent.bom_components || []).forEach((comp) => {
            const cKey = String(comp.product_id || comp.sku);
            if (next[cKey] === undefined) {
              next[cKey] = true; // default expanded
            }
          });
        });
        return next;
      });
    }
  }, [rawItems]);

  const toggleParentExpand = (key: string) => {
    setExpandedParents((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  const toggleComponentExpand = (key: string) => {
    setExpandedComponents((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  const toggleAllExpand = () => {
    const allExpanded = rawItems.every(
      (item) => expandedParents[String(item.product_id || item.sku)]
    );
    const nextParents: Record<string, boolean> = {};
    const nextComps: Record<string, boolean> = {};
    rawItems.forEach((item) => {
      nextParents[String(item.product_id || item.sku)] = !allExpanded;
      (item.bom_components || []).forEach((c) => {
        nextComps[String(c.product_id || c.sku)] = !allExpanded;
      });
    });
    setExpandedParents(nextParents);
    setExpandedComponents(nextComps);
  };

  // Filter items based on search and selected filter mode
  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    const matchesFilter = (item: SkuSupplyChainItem): boolean => {
      if (filterMode === "in_stock" && item.available_stock <= 0) return false;
      if (filterMode === "pr_raised" && !item.has_pr) return false;
      if (filterMode === "po_active" && !item.has_po) return false;
      if (filterMode === "delayed") {
        const hasDelayedPO = (item.pos || []).some((po) =>
          po.schedules?.some((s) => s.delay_days > 0 || s.status === "Delayed")
        );
        if (!hasDelayedPO && item.stock_status !== "Out of Stock") return false;
      }
      return true;
    };

    const matchesSearch = (item: SkuSupplyChainItem): boolean => {
      if (!q) return true;
      const inSku = (item.sku || "").toLowerCase().includes(q);
      const inName = (item.name || "").toLowerCase().includes(q);
      const inPR = (item.prs || []).some((p) => String(p.pr_id).includes(q));
      const inPO = (item.pos || []).some(
        (po) =>
          (po.po_number || "").toLowerCase().includes(q) ||
          (po.vendor || "").toLowerCase().includes(q)
      );
      const inTicket = (item.production_tickets || []).some((t) =>
        String(t.ticket_id).includes(q)
      );
      return inSku || inName || inPR || inPO || inTicket;
    };

    return rawItems
      .map((parent) => {
        const parentMatchesSearch = matchesSearch(parent);
        const parentMatchesFilter = matchesFilter(parent);

        const filteredChildren = (parent.bom_components || [])
          .map((child) => {
            const childMatchesSearch = matchesSearch(child);
            const childMatchesFilter = matchesFilter(child);

            const filteredSubChildren = (child.bom_components || []).filter(
              (sub) => matchesSearch(sub) && matchesFilter(sub)
            );

            if (childMatchesSearch && childMatchesFilter) {
              return {
                ...child,
                bom_components: filteredSubChildren.length > 0 ? filteredSubChildren : child.bom_components,
              };
            }

            if (filteredSubChildren.length > 0) {
              return { ...child, bom_components: filteredSubChildren };
            }

            return null;
          })
          .filter(Boolean) as SkuSupplyChainItem[];

        if (
          parentMatchesSearch &&
          parentMatchesFilter &&
          filteredChildren.length === 0
        ) {
          return { ...parent, bom_components: [] };
        }

        if (filteredChildren.length > 0) {
          return { ...parent, bom_components: filteredChildren };
        }

        if (parentMatchesSearch && parentMatchesFilter) {
          return parent;
        }

        return null;
      })
      .filter(Boolean) as SkuSupplyChainItem[];
  }, [rawItems, searchQuery, filterMode]);

  const filteredPackagingItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return rawPackagingItems.filter((item) => {
      if (filterMode === "in_stock" && item.available_stock <= 0) return false;
      if (filterMode === "pr_raised" && !item.has_pr) return false;
      if (filterMode === "po_active" && !item.has_po) return false;
      if (filterMode === "delayed") {
        const hasDelayedPO = (item.pos || []).some((po) =>
          po.schedules?.some((s) => s.delay_days > 0 || s.status === "Delayed")
        );
        if (!hasDelayedPO && item.stock_status !== "Out of Stock") return false;
      }
      if (!q) return true;
      const inSku = (item.sku || "").toLowerCase().includes(q);
      const inName = (item.name || "").toLowerCase().includes(q);
      const inParent = (item.parent_sku || "").toLowerCase().includes(q);
      const inPR = (item.prs || []).some((p) => String(p.pr_id).includes(q));
      const inPO = (item.pos || []).some(
        (po) =>
          (po.po_number || "").toLowerCase().includes(q) ||
          (po.vendor || "").toLowerCase().includes(q)
      );
      return inSku || inName || inParent || inPR || inPO;
    });
  }, [rawPackagingItems, searchQuery, filterMode]);

  const renderPackagingColumnCell = (pkgItems?: SkuSupplyChainItem[]) => {
    const list = pkgItems || [];
    if (list.length === 0) {
      return <span className="text-[10px] text-gray-400">—</span>;
    }
    return (
      <div className="space-y-1.5 min-w-[190px] max-w-[260px]">
        {list.map((pk, idx) => (
          <button
            key={`pkg-pill-${pk.product_id || pk.sku}-${idx}`}
            type="button"
            onClick={() => {
              setSelectedDetailItem(pk);
              setActiveDetailTab("procurement");
            }}
            className="w-full text-left p-2 rounded-lg bg-amber-50/70 dark:bg-amber-950/30 hover:bg-amber-100/80 dark:hover:bg-amber-950/50 border border-amber-200/80 dark:border-amber-800/50 transition-all cursor-pointer group/pkg"
            title="Click to view Packaging Supply Chain details"
          >
            <div className="flex items-center justify-between gap-1.5">
              <span className="font-black text-[11px] text-amber-900 dark:text-amber-200 group-hover/pkg:underline truncate">
                {pk.is_costing_only ? pk.name : pk.sku}
              </span>
              <span
                className={`text-[9px] font-bold px-1.5 py-0.2 rounded shrink-0 ${
                  pk.has_pr
                    ? "bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300"
                    : pk.available_stock > 0
                    ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
                    : "bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400"
                }`}
              >
                {pk.has_pr ? `PR #${pk.latest_pr_id}` : pk.is_costing_only ? "Costing" : `${pk.available_stock} ${pk.uom}`}
              </span>
            </div>
            {!pk.is_costing_only && (
              <p className="text-[10px] text-gray-600 dark:text-gray-400 truncate mt-0.5">
                {pk.name}
              </p>
            )}
            <div className="flex items-center gap-2 text-[9px] text-gray-500 mt-0.5 flex-wrap">
              <span>Ratio: <strong>{pk.bom_qty} {pk.uom}</strong></span>
              {!pk.is_costing_only && (
                <span>
                  Stock:{" "}
                  <strong className={pk.available_stock > 0 ? "text-emerald-600" : "text-rose-600"}>
                    {pk.available_stock} {pk.uom}
                  </strong>
                </span>
              )}
              {pk.has_po && pk.latest_po_number && (
                <span className="text-indigo-700 dark:text-indigo-300 font-bold">
                  PO: {pk.latest_po_number}
                </span>
              )}
            </div>
          </button>
        ))}
      </div>
    );
  };

  // Shared Production / Inventory Tickets cell renderer with live status badges + quick add button
  const renderProductionTicketsCell = (item: SkuSupplyChainItem, compact = false) => {
    const tks = Array.isArray(item.production_tickets) ? item.production_tickets : [];
    const preview = compact ? tks.slice(0, 1) : tks.slice(0, 2);

    const getStatusClasses = (st: string) => {
      const s = (st || "").toLowerCase();
      if (s === "completed") {
        return "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800";
      }
      if (s.includes("progress")) {
        return "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800";
      }
      if (s.includes("overdue") || s.includes("delay") || s === "cancelled") {
        return "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800";
      }
      return "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800";
    };

    return (
      <div className="space-y-1.5">
        {preview.length > 0 ? (
          <>
            {preview.map((tk) => (
              <div key={tk.ticket_id} className="space-y-0.5">
                <div className="flex items-center gap-1 flex-wrap">
                  <Link
                    href={`/project-house/Tickets/${tk.ticket_id}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-black text-xs text-amber-900 dark:text-amber-300 hover:underline"
                    title={`Open ${tk.project_name} (#${tk.ticket_id})`}
                  >
                    <Factory size={compact ? 11 : 13} className="text-amber-600 dark:text-amber-400 shrink-0" />
                    Ticket #{tk.ticket_id}
                  </Link>
                  <span className="text-[10px] font-bold text-gray-500">
                    ({tk.allocated_qty || 0} {item.uom})
                  </span>
                </div>
                <div className="flex items-center gap-1 flex-wrap">
                  <span
                    className={`inline-block text-[9px] font-bold px-1.5 py-0.5 rounded-md border ${getStatusClasses(
                      tk.status
                    )}`}
                  >
                    {tk.ticket_type || "Prod"} &bull; {tk.status}
                  </span>
                  {tk.completion_qty > 0 && (
                    <span className="text-[9px] font-bold text-emerald-600 dark:text-emerald-400">
                      Done: {tk.completion_qty}
                    </span>
                  )}
                </div>
              </div>
            ))}
            {tks.length > preview.length && (
              <button
                type="button"
                onClick={() => {
                  setSelectedDetailItem(item);
                  setActiveDetailTab("production");
                }}
                className="text-[10px] font-bold text-indigo-600 hover:underline cursor-pointer"
              >
                +{tks.length - preview.length} more ticket(s)
              </button>
            )}
          </>
        ) : (
          <span className="inline-flex items-center gap-1 text-[10px] font-medium text-gray-400">
            <span className="w-1.5 h-1.5 rounded-full bg-gray-300 dark:bg-gray-600" />
            No Ticket
          </span>
        )}
        {item.product_id && (
          <div>
            <button
              type="button"
              onClick={() => openPushToProductionModal([item], "add_to_existing")}
              className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-700 dark:text-amber-300 hover:text-amber-900 bg-amber-50/80 dark:bg-amber-950/30 hover:bg-amber-100 border border-amber-200/80 dark:border-amber-800 px-1.5 py-0.5 rounded-md transition-colors cursor-pointer"
              title={`Add ${item.sku} to active Production ticket or create new Inventory ticket`}
            >
              <Plus size={10} /> Prod / Inv
            </button>
          </div>
        )}
      </div>
    );
  };

  const getPoStatusBadgeClass = (st?: string) => {
    const s = (st || "").toLowerCase();
    if (s.includes("complet") || s.includes("inward received")) {
      return "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800";
    }
    if (s.includes("partial") || s.includes("transit")) {
      return "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800";
    }
    if (s.includes("delay")) {
      return "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800";
    }
    if (s.includes("releas") || s.includes("approv")) {
      return "bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300 dark:border-indigo-800";
    }
    return "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800";
  };

  const renderPoColumnCell = (item: SkuSupplyChainItem, isParentRow = false) => {
    if (!item.has_po || !item.pos || item.pos.length === 0) {
      return isParentRow ? (
        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-gray-400">
          <span className="w-1.5 h-1.5 rounded-full bg-gray-300 dark:bg-gray-600" />
          No PO Placed
        </span>
      ) : (
        <span className="text-[10px] text-gray-400">No PO</span>
      );
    }

    const latestPo = item.pos[0];
    const latestReceipt = latestPo.receipts && latestPo.receipts.length > 0 ? latestPo.receipts[0] : null;

    return (
      <div className="space-y-1 min-w-[175px]">
        <div className="flex items-center gap-1.5 flex-wrap">
          <Truck size={12} className="text-indigo-600 dark:text-indigo-400 shrink-0" />
          <span className="font-black text-xs text-gray-900 dark:text-white">
            {item.latest_po_number}
          </span>
          {item.pos.length > 1 && (
            <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300 border border-gray-200 dark:border-gray-700">
              +{item.pos.length - 1} more
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 flex-wrap text-[10px]">
          <span className={`font-bold px-1.5 py-0.2 rounded border ${getPoStatusBadgeClass(item.latest_po_status)}`}>
            {item.latest_po_status}
          </span>
          {item.latest_delivery_date && (
            <span className="font-semibold text-gray-500 dark:text-gray-400">
              Due: {item.latest_delivery_date}
            </span>
          )}
        </div>

        {latestPo.vendor && latestPo.vendor !== "Vendor" && (
          <p className="text-[10px] text-gray-500 dark:text-gray-400 truncate max-w-[190px]" title={latestPo.vendor}>
            {latestPo.vendor}
          </p>
        )}

        {latestReceipt && (
          <div className="flex items-center gap-1 flex-wrap text-[9px] font-bold text-emerald-700 dark:text-emerald-400">
            {latestReceipt.ge_no && (
              <span className="px-1.5 py-0.2 rounded bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800">
                {latestReceipt.ge_no}
              </span>
            )}
            {latestReceipt.grn_number && (
              <span className="px-1.5 py-0.2 rounded bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300 border border-teal-200 dark:border-teal-800">
                {latestReceipt.grn_number}
              </span>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className={`space-y-6 pt-6 border-t border-gray-200 dark:border-gray-800 ${className}`}>
      {/* ── SECTION HEADER ── */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white p-6 rounded-2xl shadow-xl border border-indigo-900/40 relative overflow-hidden">
        {/* Subtle background glow */}
        <div className="absolute -top-16 -right-16 w-64 h-64 bg-indigo-500/10 rounded-full blur-3xl pointer-events-none" />

        <div className="space-y-1 z-10">
          <div className="flex items-center gap-2.5 flex-wrap">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-black uppercase tracking-wider bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
              <Sparkles size={12} className="text-indigo-400" /> Executive Supply Chain Tracker
            </span>
            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-300 bg-white/10 px-2.5 py-1 rounded-full">
              Ticket #{ticketId} &bull; {ticketName || "NPD Project"}
            </span>
          </div>
          <h2 className="text-xl font-black tracking-tight text-white flex items-center gap-2 pt-1">
            <Layers className="text-indigo-400" size={22} />
            Linked NPD SKUs &amp; Supply Chain Execution
          </h2>
          <p className="text-xs text-slate-300 font-medium max-w-3xl leading-relaxed">
            Live operational visibility for Finished Goods (e.g., <span className="text-indigo-300 font-bold">SET-0399</span>) and all formulated BOM components. Tracks Purchase Requisitions (PR), Purchase Orders (PO), delivery timelines, real-time warehouse inventory, and production tickets.
          </p>
        </div>

        <div className="flex items-center gap-2.5 z-10 shrink-0 flex-wrap">
          <button
            type="button"
            onClick={() => setIsLinkSkuOpen(true)}
            className="flex items-center gap-2 px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 active:scale-95 text-white rounded-xl text-xs font-bold transition-all shadow-md shadow-indigo-600/30 cursor-pointer"
            title="Link an existing finished good SKU or BOM component to this NPD Ticket"
          >
            <Plus size={15} /> + Link SKU to Ticket
          </button>
          <button
            type="button"
            onClick={() => refetch()}
            disabled={isLoading || isRefetching}
            className="flex items-center gap-2 px-4 py-2.5 bg-white/10 hover:bg-white/20 active:scale-95 text-white rounded-xl text-xs font-bold transition-all border border-white/15 shadow-sm disabled:opacity-50 cursor-pointer"
            title="Refresh Live Supply Chain Status"
          >
            <RefreshCw size={14} className={isLoading || isRefetching ? "animate-spin" : ""} />
            {isRefetching ? "Refreshing..." : "Refresh Live"}
          </button>
        </div>
      </div>

      {/* ── EXECUTIVE KPI METRIC CARDS ── */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        {/* KPI 1: Total SKUs & BOM */}
        <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 p-4 rounded-xl shadow-xs space-y-1">
          <div className="flex items-center justify-between text-gray-500 dark:text-gray-400">
            <span className="text-[11px] font-bold uppercase tracking-wider">Total BOM Items</span>
            <Boxes size={16} className="text-purple-600 dark:text-purple-400" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-black text-gray-900 dark:text-white">
              {summary.total_skus}
            </span>
            <span className="text-[10px] font-bold text-gray-500">
              ({summary.parent_skus_count} FG &bull; {summary.bom_components_count} RM &bull; {summary.packaging_count || 0} Pack)
            </span>
          </div>
          <p className="text-[10px] text-gray-400">Master code &amp; subcomponents</p>
        </div>

        {/* KPI 2: Procurement Readiness */}
        <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 p-4 rounded-xl shadow-xs space-y-1">
          <div className="flex items-center justify-between text-blue-600 dark:text-blue-400">
            <span className="text-[11px] font-bold uppercase tracking-wider">PR Coverage</span>
            <FileText size={16} />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-black text-blue-600 dark:text-blue-400">
              {summary.procurement_readiness_pct}%
            </span>
            <span className="text-[10px] font-bold text-gray-500">
              ({summary.pr_raised_count}/{summary.total_skus || 1} Raised)
            </span>
          </div>
          {/* Mini progress bar */}
          <div className="w-full bg-gray-100 dark:bg-gray-800 h-1.5 rounded-full overflow-hidden">
            <div
              className="bg-blue-600 h-full rounded-full transition-all duration-500"
              style={{ width: `${summary.procurement_readiness_pct}%` }}
            />
          </div>
        </div>

        {/* KPI 3: PO Placed & Active */}
        <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 p-4 rounded-xl shadow-xs space-y-1">
          <div className="flex items-center justify-between text-indigo-600 dark:text-indigo-400">
            <span className="text-[11px] font-bold uppercase tracking-wider">POs Placed</span>
            <Truck size={16} />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-black text-indigo-600 dark:text-indigo-400">
              {summary.po_raised_count}
            </span>
            <span className="text-[10px] font-bold text-gray-500">
              Active Orders
            </span>
          </div>
          <p className="text-[10px] text-gray-400">Vendor delivery tracked</p>
        </div>

        {/* KPI 4: Live Stock Coverage */}
        <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 p-4 rounded-xl shadow-xs space-y-1">
          <div className="flex items-center justify-between text-emerald-600 dark:text-emerald-400">
            <span className="text-[11px] font-bold uppercase tracking-wider">Inventory Ready</span>
            <Warehouse size={16} />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-black text-emerald-600 dark:text-emerald-400">
              {summary.inventory_coverage_pct}%
            </span>
            <span className="text-[10px] font-bold text-gray-500">
              ({summary.in_stock_count}/{summary.total_skus || 1} In Stock)
            </span>
          </div>
          <div className="w-full bg-gray-100 dark:bg-gray-800 h-1.5 rounded-full overflow-hidden">
            <div
              className="bg-emerald-500 h-full rounded-full transition-all duration-500"
              style={{ width: `${summary.inventory_coverage_pct}%` }}
            />
          </div>
        </div>

        {/* KPI 5: Production / Inventory Tickets */}
        <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 p-4 rounded-xl shadow-xs space-y-1 col-span-2 md:col-span-1">
          <div className="flex items-center justify-between text-amber-600 dark:text-amber-400">
            <span className="text-[11px] font-bold uppercase tracking-wider">Production Runs</span>
            <Factory size={16} />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-black text-amber-600 dark:text-amber-400">
              {summary.production_tickets_count}
            </span>
            <span className="text-[10px] font-bold text-gray-500">
              Tickets Logged
            </span>
          </div>
          <p className="text-[10px] text-gray-400">Assembly &amp; Inventory jobs</p>
        </div>
      </div>

      {/* ── TOOLBAR: SEARCH & STATUS FILTER TABS ── */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-gray-50 dark:bg-gray-900/60 p-3 rounded-xl border border-gray-200 dark:border-gray-800">
        {/* Search */}
        <div className="relative flex-1 max-w-md">
          <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search SKU code, component, PR#, PO#, or Vendor..."
            className="w-full bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl pl-9 pr-3 py-2 text-xs text-gray-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500 font-medium placeholder:text-gray-400"
          />
        </div>

        {/* Filter Pills */}
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-[10px] uppercase font-bold text-gray-400 mr-1 flex items-center gap-1">
            <Filter size={11} /> Filter:
          </span>
          <button
            type="button"
            onClick={() => setFilterMode("all")}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              filterMode === "all"
                ? "bg-indigo-600 text-white shadow-xs font-black"
                : "bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 border border-gray-200 dark:border-gray-700 hover:bg-gray-100"
            }`}
          >
            All Items
          </button>
          <button
            type="button"
            onClick={() => setFilterMode("in_stock")}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              filterMode === "in_stock"
                ? "bg-emerald-600 text-white shadow-xs font-black"
                : "bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 border border-gray-200 dark:border-gray-700 hover:bg-gray-100"
            }`}
          >
            In Stock
          </button>
          <button
            type="button"
            onClick={() => setFilterMode("pr_raised")}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              filterMode === "pr_raised"
                ? "bg-blue-600 text-white shadow-xs font-black"
                : "bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 border border-gray-200 dark:border-gray-700 hover:bg-gray-100"
            }`}
          >
            PR Raised
          </button>
          <button
            type="button"
            onClick={() => setFilterMode("po_active")}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              filterMode === "po_active"
                ? "bg-indigo-600 text-white shadow-xs font-black"
                : "bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 border border-gray-200 dark:border-gray-700 hover:bg-gray-100"
            }`}
          >
            PO Placed
          </button>
          <button
            type="button"
            onClick={() => setFilterMode("delayed")}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              filterMode === "delayed"
                ? "bg-rose-600 text-white shadow-xs font-black"
                : "bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 border border-gray-200 dark:border-gray-700 hover:bg-gray-100"
            }`}
          >
            Delayed / Attention
          </button>

          {rawItems.length > 0 && (
            <button
              type="button"
              onClick={toggleAllExpand}
              className="ml-2 text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:underline px-2 py-1 cursor-pointer"
            >
              Toggle All
            </button>
          )}

          {selectedSkusForTask.length > 0 && (
            <div className="flex items-center gap-1.5 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 px-2.5 py-1 rounded-lg flex-wrap">
              {onCreateTaskForSkus && (
                <button
                  type="button"
                  onClick={handleTriggerCreateTaskForSelected}
                  className="flex items-center gap-1 text-xs font-bold text-emerald-700 dark:text-emerald-300 hover:text-emerald-800 cursor-pointer"
                  title="Create a new NPD Task linked to the selected SKUs"
                >
                  <Plus size={13} />
                  Task ({selectedSkusForTask.length})
                </button>
              )}
              <button
                type="button"
                onClick={() => openPushToProductionModal(selectedSkusForTask, "add_to_existing")}
                className="flex items-center gap-1 text-xs font-bold text-amber-700 dark:text-amber-300 hover:text-amber-900 bg-amber-100/70 dark:bg-amber-900/40 px-2 py-0.5 rounded-md cursor-pointer"
                title="Add selected SKUs to an active Production ticket or create a Production-Inventory ticket"
              >
                <Factory size={12} />
                Prod / Inv ({selectedSkusForTask.filter((s) => Number(s.product_id) > 0).length})
              </button>
              <button
                type="button"
                onClick={() => setSelectedSkusForTask([])}
                className="text-[10px] font-semibold text-gray-500 hover:text-rose-600 px-1 cursor-pointer"
                title="Clear SKU selection"
              >
                Clear
              </button>
            </div>
          )}

          <Link
            href={`/product-master/product-type?type_id=7&npd_ticket_id=${ticketId}&create=1`}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/40 dark:hover:bg-amber-900/50 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800 rounded-lg text-xs font-bold transition-all shadow-2xs shrink-0"
            title="Open Create Sample SKU page (Product Type: Sample) linked to this NPD Ticket"
          >
            <Plus size={13} /> Sample SKU
            <ExternalLink size={11} className="opacity-70" />
          </Link>

          <Link
            href={`/product-master/product-type?type_id=3&npd_ticket_id=${ticketId}&create=1`}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-1.5 px-3 py-1.5 bg-purple-50 hover:bg-purple-100 dark:bg-purple-950/40 dark:hover:bg-purple-900/50 text-purple-800 dark:text-purple-300 border border-purple-200 dark:border-purple-800 rounded-lg text-xs font-bold transition-all shadow-2xs shrink-0"
            title="Open Create Customisation SKU page (Product Type: Customisation) linked to this NPD Ticket"
          >
            <Plus size={13} /> Customisation SKU
            <ExternalLink size={11} className="opacity-70" />
          </Link>

          <button
            type="button"
            onClick={() => setIsLinkSkuOpen(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 active:scale-95 text-white rounded-lg text-xs font-bold transition-all shadow-xs cursor-pointer shrink-0"
            title="Link an existing finished good SKU or BOM component to this NPD Ticket"
          >
            <Plus size={13} /> + Link SKU to Ticket
          </button>
        </div>
      </div>

      {/* ── TABLE VIEW ── */}
      {isLoading ? (
        <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl p-12 text-center space-y-3">
          <RefreshCw size={28} className="animate-spin text-indigo-600 mx-auto" />
          <p className="text-sm font-bold text-gray-700 dark:text-gray-300">
            Gathering live PR, PO, Stock &amp; Production ticket telemetry...
          </p>
          <p className="text-xs text-gray-400">Checking inventory, purchase orders, and manufacturing tickets</p>
        </div>
      ) : isError ? (
        <div className="bg-rose-50/60 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-900/40 rounded-2xl p-10 text-center space-y-3 shadow-xs">
          <AlertTriangle size={32} className="text-rose-500 mx-auto" />
          <h3 className="text-base font-black text-rose-900 dark:text-rose-300">
            Failed to Load Supply Chain Telemetry
          </h3>
          <p className="text-xs text-rose-600 dark:text-rose-400 max-w-md mx-auto">
            {error instanceof Error ? error.message : "An unexpected error occurred while fetching supply chain status."}
          </p>
          <div className="flex items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => refetch()}
              className="px-4 py-2 bg-rose-600 hover:bg-rose-700 active:scale-95 text-white text-xs font-bold rounded-xl shadow-xs cursor-pointer"
            >
              Retry
            </button>
            <button
              type="button"
              onClick={() => setIsLinkSkuOpen(true)}
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 active:scale-95 text-white text-xs font-bold rounded-xl shadow-xs cursor-pointer"
            >
              + Link SKU Anyway
            </button>
          </div>
        </div>
      ) : filteredItems.length === 0 && filteredPackagingItems.length === 0 ? (
        <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl p-12 text-center space-y-3 shadow-xs">
          <div className="w-14 h-14 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400 rounded-2xl flex items-center justify-center mx-auto">
            <Boxes size={28} />
          </div>
          <h3 className="text-base font-black text-gray-900 dark:text-white">
            {rawItems.length === 0 && rawPackagingItems.length === 0 ? "No SKUs Linked to Ticket Yet" : "No Items Match Current Filter"}
          </h3>
          <p className="text-xs text-gray-500 dark:text-gray-400 max-w-md mx-auto">
            {rawItems.length === 0 && rawPackagingItems.length === 0
              ? `Link an existing master SKU (e.g. SET-0399) to auto-populate full live procurement and delivery telemetry for it and its formulated BOM components.`
              : "Try adjusting your search terms or filter mode above to see other BOM components."}
          </p>
          {rawItems.length === 0 && rawPackagingItems.length === 0 && (
            <div className="pt-3 flex flex-col items-center gap-3">
              <button
                type="button"
                onClick={() => setIsLinkSkuOpen(true)}
                className="flex items-center gap-2 px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 active:scale-95 text-white rounded-xl text-xs font-bold transition-all shadow-md shadow-indigo-600/30 cursor-pointer"
              >
                <Plus size={15} /> + Link Existing SKU to This Ticket
              </button>
              <span className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/40 px-3 py-1.5 rounded-lg border border-indigo-200 dark:border-indigo-800">
                Tip: Search &amp; select any master SKU (e.g. SET-0399) to auto-link it and its formulated BOM components.
              </span>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-6">
        {filteredItems.length > 0 && (
        <div className="border border-gray-200 dark:border-gray-800 rounded-2xl overflow-hidden shadow-sm bg-white dark:bg-gray-900">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[1100px]">
              <thead>
                <tr className="bg-gray-50 dark:bg-gray-900/80 text-gray-500 dark:text-gray-400 text-[10px] uppercase font-black tracking-wider border-b border-gray-200 dark:border-gray-800">
                  <th className="px-4 py-3.5 w-10 text-center">#</th>
                  <th className="px-4 py-3.5 font-bold">SKU Code &amp; Component</th>
                  <th className="px-4 py-3.5 font-bold">Packaging Material</th>
                  <th className="px-4 py-3.5 font-bold text-center">BOM Ratio</th>
                  <th className="px-4 py-3.5 font-bold">Live Warehouse Stock</th>
                  <th className="px-4 py-3.5 font-bold">Purchase Requisition (PR)</th>
                  <th className="px-4 py-3.5 font-bold">Purchase Order (PO) &amp; Timeline</th>
                  <th className="px-4 py-3.5 font-bold">Production / Inv Tickets</th>
                  <th className="px-4 py-3.5 text-right font-bold pr-5">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-gray-800 text-xs">
                {filteredItems.map((parent, pIdx) => {
                  const parentKey = String(parent.product_id || parent.sku);
                  const isExpanded = !!expandedParents[parentKey];
                  const hasChildren = (parent.bom_components || []).length > 0;

                  return (
                    <React.Fragment key={`parent-${parent.product_id}-${pIdx}`}>
                      {/* ── PARENT FINISHED GOOD ROW ── */}
                      <tr className="bg-gradient-to-r from-indigo-50/60 via-purple-50/30 to-transparent dark:from-indigo-950/20 dark:via-purple-950/10 dark:to-transparent hover:bg-indigo-50/80 transition-colors border-b border-indigo-100/60 dark:border-indigo-900/30">
                        {/* Expand/Collapse Toggle */}
                        <td className="px-4 py-4 text-center">
                          {hasChildren ? (
                            <button
                              type="button"
                              onClick={() => toggleParentExpand(parentKey)}
                              className="p-1 rounded-lg hover:bg-indigo-100 dark:hover:bg-indigo-900/60 text-indigo-600 dark:text-indigo-400 transition-transform cursor-pointer"
                              title={isExpanded ? "Collapse BOM components" : "Expand BOM components"}
                            >
                              {isExpanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                            </button>
                          ) : (
                            <span className="w-4 h-4 rounded-full bg-indigo-100 dark:bg-indigo-900/40 text-indigo-600 inline-flex items-center justify-center text-[10px] font-bold">
                              •
                            </span>
                          )}
                        </td>

                        {/* SKU Code & Details */}
                        <td className="px-4 py-4">
                          <div className="flex items-start gap-2.5">
                            {onCreateTaskForSkus && (
                              <input
                                type="checkbox"
                                checked={isSkuSelectedForTask(parent.sku)}
                                onChange={() =>
                                  toggleSelectSkuForTask({
                                    product_id: parent.product_id,
                                    sku: parent.sku,
                                    name: parent.name,
                                    type: parent.type || "FG",
                                  })
                                }
                                title={`Select ${parent.sku} to create an NPD Task`}
                                className="mt-1 h-4 w-4 rounded border-indigo-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer shrink-0"
                              />
                            )}
                            <div>
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="font-black text-sm text-indigo-900 dark:text-indigo-300 tracking-tight">
                                  {parent.sku}
                                </span>
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-black uppercase bg-indigo-600 text-white shadow-2xs">
                                  ⭐ Main Finished Good
                                </span>
                                {hasChildren && (
                                  <span className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400 bg-indigo-100 dark:bg-indigo-950 px-2 py-0.5 rounded-md border border-indigo-200 dark:border-indigo-800">
                                    {parent.bom_components?.length} BOM Components
                                  </span>
                                )}
                              </div>
                              <p className="text-xs font-bold text-gray-800 dark:text-gray-200 mt-0.5">
                                {parent.name}
                              </p>
                            </div>
                          </div>
                        </td>

                        {/* Packaging Material */}
                        <td className="px-4 py-4 align-top">
                          {renderPackagingColumnCell(parent.packaging_materials)}
                        </td>

                        {/* BOM Ratio */}
                        <td className="px-4 py-4 text-center">
                          <span className="font-extrabold text-xs text-gray-900 dark:text-white">
                            1 {parent.uom}
                          </span>
                          <span className="block text-[10px] text-gray-400 uppercase font-semibold">
                            Final Unit
                          </span>
                        </td>

                        {/* Live Stock */}
                        <td className="px-4 py-4">
                          <div className="space-y-1">
                            <div className="flex items-center gap-1.5">
                              <span
                                className={`w-2 h-2 rounded-full ${
                                  parent.available_stock > (parent.min_stock || 0)
                                    ? "bg-emerald-500 ring-2 ring-emerald-500/20"
                                    : parent.available_stock > 0
                                    ? "bg-amber-500 ring-2 ring-amber-500/20"
                                    : "bg-rose-500 ring-2 ring-rose-500/20"
                                }`}
                              />
                              <span className="font-black text-xs text-gray-900 dark:text-white">
                                {parent.available_stock.toLocaleString()} {parent.uom}
                              </span>
                            </div>
                            <span
                              className={`inline-block text-[10px] font-bold px-2 py-0.5 rounded-md border ${
                                parent.stock_status === "In Stock"
                                  ? "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300"
                                  : parent.stock_status === "Low Stock"
                                  ? "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300"
                                  : "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300"
                              }`}
                            >
                              {parent.stock_status}
                            </span>
                          </div>
                        </td>

                        {/* PR Status */}
                        <td className="px-4 py-4">
                          {parent.has_pr && parent.prs.length > 0 ? (
                            <div className="space-y-1">
                              <div className="flex items-center gap-1.5">
                                <FileText size={13} className="text-blue-600 dark:text-blue-400" />
                                <span className="font-black text-xs text-blue-700 dark:text-blue-300">
                                  PR #{parent.latest_pr_id}
                                </span>
                              </div>
                              <span
                                className={`inline-block text-[10px] font-bold px-2 py-0.5 rounded-md border ${
                                  parent.latest_pr_status === "Approved"
                                    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                    : parent.latest_pr_status === "Reviewed"
                                    ? "bg-blue-50 text-blue-700 border-blue-200"
                                    : "bg-amber-50 text-amber-700 border-amber-200"
                                }`}
                              >
                                {parent.latest_pr_status} &bull; {parent.total_pr_qty} {parent.uom}
                              </span>
                            </div>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-gray-400">
                              <span className="w-1.5 h-1.5 rounded-full bg-gray-300 dark:bg-gray-600" />
                              No PR Raised
                            </span>
                          )}
                        </td>

                        {/* PO Status & Delivery Timeline */}
                        <td className="px-4 py-4">
                          {renderPoColumnCell(parent, true)}
                        </td>

                        {/* Production / Inventory Tickets */}
                        <td className="px-4 py-4">
                          {renderProductionTicketsCell(parent, false)}
                        </td>

                        {/* Action Details & Unlink */}
                        <td className="px-4 py-4 text-right pr-5">
                          <div className="flex items-center justify-end gap-1.5">
                            {onCreateTaskForSkus && (
                              <button
                                type="button"
                                onClick={() =>
                                  onCreateTaskForSkus([
                                    {
                                      product_id: parent.product_id,
                                      sku: parent.sku,
                                      name: parent.name,
                                      type: parent.type || "FG",
                                    },
                                  ])
                                }
                                className="p-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 transition-all font-bold text-xs inline-flex items-center gap-1 shadow-2xs cursor-pointer"
                                title={`Create Task for ${parent.sku}`}
                              >
                                <Plus size={13} /> Task
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedDetailItem(parent);
                                setActiveDetailTab("procurement");
                              }}
                              className="p-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300 transition-all font-bold text-xs inline-flex items-center gap-1 shadow-2xs cursor-pointer"
                              title="View Full Supply Chain Breakdown"
                            >
                              <Eye size={14} /> View
                            </button>
                            <button
                              type="button"
                              onClick={() => handleUnlinkSku(parent.product_id, parent.sku)}
                              className="p-2 rounded-xl text-gray-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                              title={`Unlink ${parent.sku} from NPD Ticket`}
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </td>
                      </tr>

                      {/* ── BOM SUBCOMPONENTS ROWS (COLLAPSIBLE) ── */}
                      {isExpanded &&
                        parent.bom_components?.map((comp, cIdx) => {
                          const cKey = String(comp.product_id || comp.sku);
                          const hasSubComponents = (comp.bom_components || []).length > 0;
                          const isCompExpanded = !!expandedComponents[cKey];

                          return (
                            <React.Fragment key={`comp-${comp.product_id}-${cIdx}`}>
                              <tr className="bg-gray-50/40 dark:bg-gray-950/20 hover:bg-gray-100/50 dark:hover:bg-gray-800/30 transition-colors">
                                {/* Branch connector or sub-expand icon */}
                                <td className="px-4 py-3.5 text-center">
                                  {hasSubComponents ? (
                                    <button
                                      type="button"
                                      onClick={() => toggleComponentExpand(cKey)}
                                      className="p-1 rounded-lg hover:bg-indigo-100 dark:hover:bg-indigo-900/60 text-indigo-600 dark:text-indigo-400 transition-transform cursor-pointer"
                                      title={isCompExpanded ? "Collapse raw materials" : "Expand raw materials"}
                                    >
                                      {isCompExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                                    </button>
                                  ) : (
                                    <div className="flex items-center justify-center">
                                      <span className="w-4 h-0.5 bg-gray-300 dark:bg-gray-700" />
                                    </div>
                                  )}
                                </td>

                                {/* Component SKU & Type */}
                                <td className="px-4 py-3.5 pl-6">
                                  <div className="flex items-start gap-2">
                                    {onCreateTaskForSkus && (
                                      <input
                                        type="checkbox"
                                        checked={isSkuSelectedForTask(comp.sku)}
                                        onChange={() =>
                                          toggleSelectSkuForTask({
                                            product_id: comp.product_id,
                                            sku: comp.sku,
                                            name: comp.name,
                                            type: comp.type || "component",
                                          })
                                        }
                                        title={`Select ${comp.sku} to create an NPD Task`}
                                        className="mt-0.5 h-3.5 w-3.5 rounded border-indigo-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer shrink-0"
                                      />
                                    )}
                                    <div>
                                      <div className="flex items-center gap-1.5 flex-wrap">
                                        <span className="font-bold text-xs text-gray-900 dark:text-white">
                                          {comp.sku}
                                        </span>
                                        <span className="text-[9px] font-bold px-1.5 py-0.2 rounded uppercase bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400 border border-gray-200 dark:border-gray-700">
                                          {comp.type === "raw_material" ? "RM" : comp.type || "Component"}
                                        </span>
                                        {hasSubComponents && (
                                          <span className="text-[9px] font-bold text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/60 px-1.5 py-0.5 rounded border border-indigo-200 dark:border-indigo-800">
                                            {comp.bom_components?.length} Raw Materials
                                          </span>
                                        )}
                                      </div>
                                      <p className="text-[11px] text-gray-500 dark:text-gray-400">
                                        {comp.name}
                                      </p>
                                    </div>
                                  </div>
                                </td>

                                {/* Packaging Material */}
                                <td className="px-4 py-3.5 align-top">
                                  {renderPackagingColumnCell(comp.packaging_materials)}
                                </td>

                                {/* BOM Ratio */}
                                <td className="px-4 py-3.5 text-center font-bold text-xs text-gray-700 dark:text-gray-300">
                                  {comp.bom_qty} {comp.uom}
                                </td>

                                {/* Live Stock */}
                                <td className="px-4 py-3.5">
                                  <div className="space-y-0.5">
                                    <div className="flex items-center gap-1.5">
                                      <span
                                        className={`w-2 h-2 rounded-full ${
                                          comp.available_stock > (comp.min_stock || 0)
                                            ? "bg-emerald-500"
                                            : comp.available_stock > 0
                                            ? "bg-amber-500"
                                            : "bg-rose-500"
                                        }`}
                                      />
                                      <span className="font-bold text-xs text-gray-800 dark:text-gray-200">
                                        {comp.available_stock.toLocaleString()} {comp.uom}
                                      </span>
                                    </div>
                                    <span
                                      className={`inline-block text-[9px] font-bold px-1.5 py-0.5 rounded ${
                                        comp.stock_status === "In Stock"
                                          ? "text-emerald-700 dark:text-emerald-400"
                                          : comp.stock_status === "Low Stock"
                                          ? "text-amber-700 dark:text-amber-400"
                                          : "text-rose-700 dark:text-rose-400"
                                      }`}
                                    >
                                      {comp.stock_status}
                                    </span>
                                  </div>
                                </td>

                                {/* PR Status */}
                                <td className="px-4 py-3.5">
                                  {comp.has_pr && comp.prs.length > 0 ? (
                                    <div className="space-y-0.5">
                                      <span className="font-bold text-xs text-blue-600 dark:text-blue-400 block">
                                        PR #{comp.latest_pr_id}
                                      </span>
                                      <span className="text-[10px] text-gray-500">
                                        {comp.latest_pr_status} &bull; {comp.total_pr_qty} {comp.uom}
                                      </span>
                                    </div>
                                  ) : (
                                    <span className="text-[10px] text-gray-400">No PR</span>
                                  )}
                                </td>

                                {/* PO Status & Delivery Timeline */}
                                <td className="px-4 py-3.5">
                                  {renderPoColumnCell(comp, false)}
                                </td>

                                {/* Production / Inv Tickets */}
                                <td className="px-4 py-3.5">
                                  {renderProductionTicketsCell(comp, true)}
                                </td>

                                {/* Details Button */}
                                <td className="px-4 py-3.5 text-right pr-5">
                                  <div className="flex items-center justify-end gap-1">
                                    {onCreateTaskForSkus && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          onCreateTaskForSkus([
                                            {
                                              product_id: comp.product_id,
                                              sku: comp.sku,
                                              name: comp.name,
                                              type: comp.type || "component",
                                            },
                                          ])
                                        }
                                        className="px-2 py-1 text-[11px] font-bold rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 transition-colors cursor-pointer inline-flex items-center gap-0.5"
                                        title={`Create Task for ${comp.sku}`}
                                      >
                                        <Plus size={11} /> Task
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setSelectedDetailItem(comp);
                                        setActiveDetailTab("procurement");
                                      }}
                                      className="p-1.5 text-gray-500 hover:text-indigo-600 hover:bg-gray-200/60 dark:hover:bg-gray-800 rounded-lg transition-colors cursor-pointer"
                                      title="View Component Breakdown"
                                    >
                                      <Eye size={13} />
                                    </button>
                                  </div>
                                </td>
                              </tr>

                              {/* ── LEVEL 2: RAW MATERIALS / SUB-COMPONENTS ── */}
                              {isCompExpanded &&
                                comp.bom_components?.map((sub, sIdx) => (
                                  <tr
                                    key={`sub-${sub.product_id || sub.sku}-${sIdx}`}
                                    className="bg-indigo-50/25 dark:bg-indigo-950/15 hover:bg-indigo-50/45 dark:hover:bg-indigo-950/30 transition-colors text-xs border-l-4 border-indigo-400 dark:border-indigo-600"
                                  >
                                    {/* Branch connector */}
                                    <td className="px-4 py-3 text-center text-gray-400 dark:text-gray-600">
                                      <div className="flex items-center justify-center">
                                        <span className="text-[11px] font-mono font-bold text-indigo-400 dark:text-indigo-400">
                                          └──
                                        </span>
                                      </div>
                                    </td>

                                    {/* Raw Material SKU & Name */}
                                    <td className="px-4 py-3 pl-10">
                                      <div className="flex items-start gap-2">
                                        {onCreateTaskForSkus && (
                                          <input
                                            type="checkbox"
                                            checked={isSkuSelectedForTask(sub.sku)}
                                            onChange={() =>
                                              toggleSelectSkuForTask({
                                                product_id: sub.product_id,
                                                sku: sub.sku,
                                                name: sub.name,
                                                type: sub.type || "raw_material",
                                              })
                                            }
                                            title={`Select ${sub.sku} to create an NPD Task`}
                                            className="mt-0.5 h-3.5 w-3.5 rounded border-emerald-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer shrink-0"
                                          />
                                        )}
                                        <div className="space-y-0.5">
                                          <div className="flex items-center gap-1.5 flex-wrap">
                                            <span className="font-extrabold text-xs text-indigo-950 dark:text-indigo-200">
                                              {sub.sku}
                                            </span>
                                            <span className="text-[8px] font-black px-1.5 py-0.2 rounded uppercase bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                                              RAW MATERIAL
                                            </span>
                                          </div>
                                          <p className="text-[11px] text-gray-500 dark:text-gray-400 truncate max-w-sm">
                                            {sub.name}
                                          </p>
                                        </div>
                                      </div>
                                    </td>

                                    {/* Packaging Material */}
                                    <td className="px-4 py-3 text-[10px] text-gray-400">
                                      —
                                    </td>

                                    {/* BOM Ratio */}
                                    <td className="px-4 py-3 text-center font-bold text-xs text-gray-700 dark:text-gray-300">
                                      {sub.bom_qty} {sub.uom}
                                    </td>

                                    {/* Live Warehouse Stock */}
                                    <td className="px-4 py-3">
                                      <div className="space-y-0.5">
                                        <div className="flex items-center gap-1.5">
                                          <span
                                            className={`w-2 h-2 rounded-full ${
                                              sub.available_stock > (sub.min_stock || 0)
                                                ? "bg-emerald-500"
                                                : sub.available_stock > 0
                                                ? "bg-amber-500"
                                                : "bg-rose-500"
                                            }`}
                                          />
                                          <span className="font-bold text-xs text-gray-800 dark:text-gray-200">
                                            {sub.available_stock.toLocaleString()} {sub.uom}
                                          </span>
                                        </div>
                                        <span
                                          className={`inline-block text-[9px] font-bold px-1.5 py-0.2 rounded ${
                                            sub.stock_status === "In Stock"
                                              ? "text-emerald-700 dark:text-emerald-400"
                                              : sub.stock_status === "Low Stock"
                                              ? "text-amber-700 dark:text-amber-400"
                                              : "text-rose-700 dark:text-rose-400"
                                          }`}
                                        >
                                          {sub.stock_status}
                                        </span>
                                      </div>
                                    </td>

                                    {/* PR Status */}
                                    <td className="px-4 py-3">
                                      {sub.has_pr && sub.prs.length > 0 ? (
                                        <div className="space-y-0.5">
                                          <span className="font-bold text-xs text-blue-600 dark:text-blue-400 block">
                                            PR #{sub.latest_pr_id}
                                          </span>
                                          <span className="text-[10px] text-gray-500">
                                            {sub.latest_pr_status} &bull; {sub.total_pr_qty} {sub.uom}
                                          </span>
                                        </div>
                                      ) : (
                                        <span className="text-[10px] text-gray-400">No PR</span>
                                      )}
                                    </td>

                                    {/* PO Status */}
                                    <td className="px-4 py-3">
                                      {renderPoColumnCell(sub, false)}
                                    </td>

                                    {/* Production Tickets */}
                                    <td className="px-4 py-3">
                                      {renderProductionTicketsCell(sub, true)}
                                    </td>

                                    {/* Details Button */}
                                    <td className="px-4 py-3 text-right pr-5">
                                      <div className="flex items-center justify-end gap-1">
                                        {onCreateTaskForSkus && (
                                          <button
                                            type="button"
                                            onClick={() =>
                                              onCreateTaskForSkus([
                                                {
                                                  product_id: sub.product_id,
                                                  sku: sub.sku,
                                                  name: sub.name,
                                                  type: sub.type || "raw_material",
                                                },
                                              ])
                                            }
                                            className="px-1.5 py-1 text-[10px] font-bold rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 transition-colors cursor-pointer inline-flex items-center gap-0.5"
                                            title={`Create Task for ${sub.sku}`}
                                          >
                                            <Plus size={10} /> Task
                                          </button>
                                        )}
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setSelectedDetailItem(sub);
                                            setActiveDetailTab("procurement");
                                          }}
                                          className="p-1.5 text-gray-400 hover:text-indigo-600 hover:bg-white dark:hover:bg-gray-800 rounded-lg transition-colors cursor-pointer"
                                          title="View Raw Material Breakdown"
                                        >
                                          <Eye size={13} />
                                        </button>
                                      </div>
                                    </td>
                                  </tr>
                                ))}
                            </React.Fragment>
                          );
                        })}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
        )}

        {/* ── DEDICATED PACKAGING MATERIALS SUPPLY CHAIN SECTION ── */}
        {filteredPackagingItems.length > 0 && (
          <div className="border border-amber-200/80 dark:border-amber-900/50 rounded-2xl overflow-hidden shadow-sm bg-white dark:bg-gray-900">
            <div className="bg-gradient-to-r from-amber-50 via-orange-50/40 to-white dark:from-amber-950/30 dark:via-orange-950/10 dark:to-gray-900 px-5 py-3.5 border-b border-amber-200/70 dark:border-amber-900/40 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="w-7 h-7 rounded-xl bg-amber-100 dark:bg-amber-900/50 text-amber-700 dark:text-amber-300 flex items-center justify-center">
                  <Package size={15} />
                </span>
                <div>
                  <h3 className="text-sm font-black text-gray-900 dark:text-white flex items-center gap-2">
                    Packaging Materials &amp; Procurement Details
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-100 dark:bg-amber-900/60 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                      {filteredPackagingItems.length} Item{filteredPackagingItems.length === 1 ? "" : "s"}
                    </span>
                  </h3>
                  <p className="text-[11px] text-gray-500 dark:text-gray-400">
                    All boxes, labels, polybags &amp; stickers required across BOM, Product Packaging, and Costing
                  </p>
                </div>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[950px]">
                <thead>
                  <tr className="bg-amber-50/40 dark:bg-gray-900/80 text-gray-500 dark:text-gray-400 text-[10px] uppercase font-black tracking-wider border-b border-gray-200 dark:border-gray-800">
                    <th className="px-4 py-3 font-bold">Packaging SKU &amp; Item</th>
                    <th className="px-4 py-3 font-bold">For SKU / Source</th>
                    <th className="px-4 py-3 font-bold text-center">BOM Ratio</th>
                    <th className="px-4 py-3 font-bold">Live Warehouse Stock</th>
                    <th className="px-4 py-3 font-bold">Purchase Requisition (PR)</th>
                    <th className="px-4 py-3 font-bold">Purchase Order (PO) &amp; Timeline</th>
                    <th className="px-4 py-3 font-bold">Production / Inv Tickets</th>
                    <th className="px-4 py-3 text-right font-bold pr-5">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-gray-800 text-xs">
                  {filteredPackagingItems.map((pk, pkIdx) => (
                    <tr
                      key={`pkg-row-${pk.product_id || pk.sku}-${pkIdx}`}
                      className="hover:bg-amber-50/30 dark:hover:bg-amber-950/15 transition-colors"
                    >
                      {/* SKU & Name */}
                      <td className="px-4 py-3.5">
                        <div className="flex items-start gap-2">
                          {onCreateTaskForSkus && (
                            <input
                              type="checkbox"
                              checked={isSkuSelectedForTask(pk.sku)}
                              onChange={() =>
                                toggleSelectSkuForTask({
                                  product_id: pk.product_id,
                                  sku: pk.sku,
                                  name: pk.name,
                                  type: pk.type || "packaging",
                                })
                              }
                              title={`Select ${pk.sku} to create an NPD Task`}
                              className="mt-0.5 h-3.5 w-3.5 rounded border-amber-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer shrink-0"
                            />
                          )}
                          <div>
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-black text-xs text-amber-950 dark:text-amber-200">
                                {pk.sku}
                              </span>
                              <span className="text-[9px] font-black px-1.5 py-0.2 rounded uppercase bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                                {pk.is_costing_only ? "COSTING PKG" : "PACKAGING"}
                              </span>
                              {pk.channel && (
                                <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-blue-50 text-blue-700 border border-blue-200">
                                  {pk.channel}
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] font-medium text-gray-600 dark:text-gray-300 mt-0.5">
                              {pk.name}
                            </p>
                          </div>
                        </div>
                      </td>

                      {/* Linked Parent / Source */}
                      <td className="px-4 py-3.5">
                        <div className="space-y-0.5">
                          <span className="font-bold text-xs text-gray-800 dark:text-gray-200 block">
                            {pk.parent_sku || ticketName || `Ticket #${ticketId}`}
                          </span>
                          <span className="text-[10px] text-gray-400">
                            {pk.source || "BOM"}
                          </span>
                        </div>
                      </td>

                      {/* BOM Ratio */}
                      <td className="px-4 py-3.5 text-center">
                        <span className="font-bold text-xs text-gray-800 dark:text-gray-200">
                          {pk.bom_qty} {pk.uom}
                        </span>
                        {pk.costing_qty ? (
                          <span className="block text-[10px] text-gray-400">
                            Req: {pk.costing_qty} {pk.uom}
                          </span>
                        ) : null}
                      </td>

                      {/* Live Warehouse Stock */}
                      <td className="px-4 py-3.5">
                        {pk.is_costing_only ? (
                          <span className="inline-block text-[10px] font-bold px-2 py-0.5 rounded bg-gray-100 dark:bg-gray-800 text-gray-500 border border-gray-200 dark:border-gray-700">
                            Unlinked SKU (Costing)
                          </span>
                        ) : (
                          <div className="space-y-0.5">
                            <div className="flex items-center gap-1.5">
                              <span
                                className={`w-2 h-2 rounded-full ${
                                  pk.available_stock > (pk.min_stock || 0)
                                    ? "bg-emerald-500"
                                    : pk.available_stock > 0
                                    ? "bg-amber-500"
                                    : "bg-rose-500"
                                }`}
                              />
                              <span className="font-bold text-xs text-gray-900 dark:text-white">
                                {pk.available_stock.toLocaleString()} {pk.uom}
                              </span>
                            </div>
                            <span
                              className={`inline-block text-[9px] font-bold px-1.5 py-0.5 rounded ${
                                pk.stock_status === "In Stock"
                                  ? "text-emerald-700 dark:text-emerald-400"
                                  : pk.stock_status === "Low Stock"
                                  ? "text-amber-700 dark:text-amber-400"
                                  : "text-rose-700 dark:text-rose-400"
                              }`}
                            >
                              {pk.stock_status}
                            </span>
                          </div>
                        )}
                      </td>

                      {/* PR Status */}
                      <td className="px-4 py-3.5">
                        {pk.has_pr && pk.prs.length > 0 ? (
                          <div className="space-y-0.5">
                            <span className="font-bold text-xs text-blue-600 dark:text-blue-400 block">
                              PR #{pk.latest_pr_id}
                            </span>
                            <span className="text-[10px] text-gray-500">
                              {pk.latest_pr_status} &bull; {pk.total_pr_qty} {pk.uom}
                            </span>
                          </div>
                        ) : (
                          <span className="text-[10px] text-gray-400">No PR</span>
                        )}
                      </td>

                      {/* PO & Delivery Timeline */}
                      <td className="px-4 py-3.5">
                        {renderPoColumnCell(pk, false)}
                      </td>

                      {/* Production / Inv Tickets */}
                      <td className="px-4 py-3.5">
                        {renderProductionTicketsCell(pk, true)}
                      </td>

                      {/* Actions */}
                      <td className="px-4 py-3.5 text-right pr-5">
                        <div className="flex items-center justify-end gap-1">
                          {onCreateTaskForSkus && (
                            <button
                              type="button"
                              onClick={() =>
                                onCreateTaskForSkus([
                                  {
                                    product_id: pk.product_id,
                                    sku: pk.sku,
                                    name: pk.name,
                                    type: pk.type || "packaging",
                                  },
                                ])
                              }
                              className="p-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 transition-all font-bold text-xs inline-flex items-center gap-1 cursor-pointer"
                              title={`Create Task for ${pk.sku}`}
                            >
                              <Plus size={12} /> Task
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedDetailItem(pk);
                              setActiveDetailTab("procurement");
                            }}
                            className="p-2 rounded-xl bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-900/60 text-amber-800 dark:text-amber-300 transition-all font-bold text-xs inline-flex items-center gap-1 cursor-pointer"
                            title="View Packaging Supply Chain Details"
                          >
                            <Eye size={13} /> View
                          </button>
                          {pk.product_id && (
                            <button
                              type="button"
                              onClick={() => handleUnlinkSku(pk.product_id as number, pk.sku)}
                              className="p-1.5 rounded-lg text-gray-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                              title={`Unlink ${pk.sku} from NPD Ticket`}
                            >
                              <Trash2 size={13} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
        </div>
      )}

      {/* ── LINK SKU TO TICKET MODAL ── */}
      <Dialog open={isLinkSkuOpen} onOpenChange={setIsLinkSkuOpen}>
        <DialogContent className="sm:max-w-[560px] p-6 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl shadow-2xl">
          <DialogHeader className="pb-3 border-b border-gray-100 dark:border-gray-800">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                <Link2 size={22} />
              </div>
              <div>
                <DialogTitle className="text-base font-black text-gray-900 dark:text-white">
                  Link SKU to NPD Ticket #{ticketId}
                </DialogTitle>
                <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                  Select an existing Finished Good or SKU from Product Master
                </p>
              </div>
            </div>
          </DialogHeader>

          <div className="space-y-4 pt-3">
            {/* Search Combobox */}
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-gray-700 dark:text-gray-300 uppercase tracking-wider flex items-center justify-between">
                <span>Select SKU / Product *</span>
                <span className="text-[10px] text-gray-400 font-normal">
                  {allProducts.length} total products available
                </span>
              </label>
              <Combobox
                options={productOptions}
                value={selectedProductId}
                onChange={(val) => setSelectedProductId(val)}
                placeholder="Search SKU code (e.g. SET-0399)..."
                searchPlaceholder="Type SKU code or product name..."
                emptyMessage={isLoadingAllProducts ? "Loading products..." : "No matching products found."}
                widthClass="w-full"
                className="rounded-xl bg-gray-50 dark:bg-gray-800 border-gray-200 dark:border-gray-700 text-xs h-10 font-medium"
              />
            </div>

            {/* Selected Product Preview Card */}
            {selectedProductObj && (
              <div className="p-3.5 bg-indigo-50/60 dark:bg-indigo-950/30 border border-indigo-200/60 dark:border-indigo-800/60 rounded-xl space-y-1.5 animate-in fade-in">
                <div className="flex items-center justify-between">
                  <span className="font-black text-xs text-indigo-950 dark:text-indigo-300">
                    {selectedProductObj.sku}
                  </span>
                  <span className="text-[10px] uppercase font-bold px-2 py-0.5 rounded bg-indigo-200/60 text-indigo-800 dark:bg-indigo-900 dark:text-indigo-300">
                    {selectedProductObj.type || "Finished Goods"}
                  </span>
                </div>
                <p className="text-xs font-medium text-gray-700 dark:text-gray-300">
                  {selectedProductObj.name || "-"}
                </p>
                <div className="flex items-center gap-4 text-[11px] text-gray-500 pt-1 border-t border-indigo-100 dark:border-indigo-900">
                  <span>Stock: <strong>{selectedProductObj.available_stock || 0} {selectedProductObj.unit_of_measure || "PCS"}</strong></span>
                  <span>COP: <strong>₹{selectedProductObj.cop || 0}</strong></span>
                  <span>MRP: <strong>₹{selectedProductObj.mrp || 0}</strong></span>
                </div>
              </div>
            )}

            {/* Checkbox: Auto-link BOM Components */}
            <div className="p-3.5 bg-gray-50 dark:bg-gray-800/40 border border-gray-200 dark:border-gray-700/60 rounded-xl">
              <label className="flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={linkBomComponents}
                  onChange={(e) => setLinkBomComponents(e.target.checked)}
                  className="mt-0.5 w-4 h-4 rounded text-indigo-600 focus:ring-indigo-500 border-gray-300 cursor-pointer"
                />
                <div className="space-y-0.5">
                  <span className="text-xs font-bold text-gray-900 dark:text-white block">
                    Auto-link all formulated BOM subcomponents
                  </span>
                  <p className="text-[11px] text-gray-500 dark:text-gray-400">
                    Automatically connects all raw materials, packaging, and subcomponents configured in Product BOM, BOM Materials, or Product Bombing to this NPD ticket.
                  </p>
                </div>
              </label>
            </div>

            {/* Action Buttons */}
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-gray-100 dark:border-gray-800">
              <button
                type="button"
                onClick={() => {
                  setIsLinkSkuOpen(false);
                  setSelectedProductId("");
                }}
                className="px-4 py-2 border border-gray-200 dark:border-gray-700 rounded-xl text-xs font-bold text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 transition-all cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleLinkSku}
                disabled={!selectedProductId || isSubmittingLink}
                className="flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white px-5 py-2 rounded-xl text-xs font-bold shadow-md shadow-indigo-600/20 active:scale-95 transition-all cursor-pointer"
              >
                {isSubmittingLink ? (
                  <>
                    <RefreshCw size={14} className="animate-spin" /> Linking...
                  </>
                ) : (
                  <>
                    <Check size={14} /> Link SKU to Ticket
                  </>
                )}
              </button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* ── COMPREHENSIVE DETAIL BREAKDOWN DIALOG ── */}
      <Dialog open={!!selectedDetailItem} onOpenChange={(open) => !open && setSelectedDetailItem(null)}>
        <DialogContent className="sm:max-w-[700px] p-0 overflow-hidden bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl shadow-2xl">
          {selectedDetailItem && (
            <>
              {/* Modal Header */}
              <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white p-5">
                <DialogHeader>
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded text-[10px] font-black uppercase bg-indigo-500/30 text-indigo-300 border border-indigo-400/30">
                      {selectedDetailItem.is_parent
                        ? "Finished Good"
                        : selectedDetailItem.type === "packaging"
                        ? "Packaging Material"
                        : "BOM Component"}
                    </span>
                    <span className="text-xs text-slate-300 font-bold">
                      {selectedDetailItem.type}
                    </span>
                  </div>
                  <DialogTitle className="text-lg font-black text-white pt-1">
                    {selectedDetailItem.sku} &bull; {selectedDetailItem.name}
                  </DialogTitle>
                </DialogHeader>

                {/* Subheader info strip */}
                <div className="flex items-center gap-4 mt-3 pt-3 border-t border-white/10 text-xs">
                  <div>
                    <span className="text-slate-400 text-[10px] uppercase font-bold block">Available Stock</span>
                    <span className="font-extrabold text-white text-sm">
                      {selectedDetailItem.available_stock} {selectedDetailItem.uom}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 text-[10px] uppercase font-bold block">BOM Ratio</span>
                    <span className="font-extrabold text-white text-sm">
                      {selectedDetailItem.bom_qty} {selectedDetailItem.uom} / unit
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 text-[10px] uppercase font-bold block">Status</span>
                    <span
                      className={`font-black text-xs px-2 py-0.5 rounded-full inline-block mt-0.5 ${
                        selectedDetailItem.stock_status === "In Stock"
                          ? "bg-emerald-500/20 text-emerald-300"
                          : selectedDetailItem.stock_status === "Low Stock"
                          ? "bg-amber-500/20 text-amber-300"
                          : "bg-rose-500/20 text-rose-300"
                      }`}
                    >
                      {selectedDetailItem.stock_status}
                    </span>
                  </div>
                </div>
              </div>

              {/* Tab Navigation in Modal */}
              <div className="flex items-center border-b border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950 px-5 pt-2">
                <button
                  type="button"
                  onClick={() => setActiveDetailTab("procurement")}
                  className={`px-4 py-2.5 text-xs font-bold border-b-2 transition-all flex items-center gap-1.5 cursor-pointer ${
                    activeDetailTab === "procurement"
                      ? "border-indigo-600 text-indigo-600 dark:text-indigo-400"
                      : "border-transparent text-gray-500 hover:text-gray-900 dark:hover:text-white"
                  }`}
                >
                  <Truck size={14} /> PR &amp; PO Delivery Timelines ({selectedDetailItem.prs.length + selectedDetailItem.pos.length})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveDetailTab("production")}
                  className={`px-4 py-2.5 text-xs font-bold border-b-2 transition-all flex items-center gap-1.5 cursor-pointer ${
                    activeDetailTab === "production"
                      ? "border-indigo-600 text-indigo-600 dark:text-indigo-400"
                      : "border-transparent text-gray-500 hover:text-gray-900 dark:hover:text-white"
                  }`}
                >
                  <Factory size={14} /> Production &amp; Inventory Tickets ({selectedDetailItem.production_tickets.length})
                </button>
                {selectedDetailItem.bom_components && selectedDetailItem.bom_components.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setActiveDetailTab("inventory" as any)}
                    className={`px-4 py-2.5 text-xs font-bold border-b-2 transition-all flex items-center gap-1.5 cursor-pointer ${
                      activeDetailTab === ("inventory" as any)
                        ? "border-indigo-600 text-indigo-600 dark:text-indigo-400"
                        : "border-transparent text-gray-500 hover:text-gray-900 dark:hover:text-white"
                    }`}
                  >
                    <Boxes size={14} /> Sub-BOM Raw Materials ({selectedDetailItem.bom_components.length})
                  </button>
                )}
              </div>

              {/* Modal Body */}
              <div className="p-5 max-h-[450px] overflow-y-auto space-y-4">
                {activeDetailTab === "procurement" && (
                  <div className="space-y-4">
                    {/* PR SECTION */}
                    <div>
                      <h4 className="text-xs font-black uppercase text-gray-500 tracking-wider mb-2 flex items-center gap-1.5">
                        <FileText size={13} className="text-blue-600" /> Purchase Requisitions (PR)
                      </h4>
                      {selectedDetailItem.prs.length > 0 ? (
                        <div className="space-y-2">
                          {selectedDetailItem.prs.map((pr) => (
                            <div
                              key={pr.pr_id}
                              className="p-3 bg-gray-50 dark:bg-gray-800/50 border border-gray-200 dark:border-gray-700/60 rounded-xl space-y-1"
                            >
                              <div className="flex items-center justify-between">
                                <span className="font-black text-xs text-blue-700 dark:text-blue-300">
                                  PR #{pr.pr_id} &bull; Qty: {pr.qty} {selectedDetailItem.uom}
                                </span>
                                <span
                                  className={`text-[10px] font-bold px-2 py-0.5 rounded border ${
                                    pr.status === "Approved"
                                      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                      : pr.status === "Reviewed"
                                      ? "bg-blue-50 text-blue-700 border-blue-200"
                                      : "bg-amber-50 text-amber-700 border-amber-200"
                                  }`}
                                >
                                  {pr.status}
                                </span>
                              </div>
                              <div className="text-[11px] text-gray-500 flex items-center gap-3 flex-wrap">
                                <span>Raised: {pr.date || "N/A"}</span>
                                <span>Target Delivery: {pr.delivery_date || "N/A"}</span>
                                <span>Location: {pr.location}</span>
                                {pr.rfq_id && (
                                  <span className="text-purple-600 dark:text-purple-400 font-bold">
                                    RFQ #{pr.rfq_id}
                                  </span>
                                )}
                                {pr.po_number && (
                                  <span className="text-indigo-700 dark:text-indigo-300 font-bold">
                                    PO: {pr.po_number}
                                  </span>
                                )}
                              </div>
                              {pr.remarks && (
                                <p className="text-[11px] text-gray-600 dark:text-gray-300 italic pt-1">
                                  &ldquo;{pr.remarks}&rdquo;
                                </p>
                              )}
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="text-xs text-gray-400 italic">No Purchase Requisitions raised for this item yet.</p>
                      )}
                    </div>

                    {/* PO & DELIVERY TIMELINE SECTION */}
                    <div>
                      <h4 className="text-xs font-black uppercase text-gray-500 tracking-wider mb-2 flex items-center gap-1.5 pt-2">
                        <Truck size={13} className="text-indigo-600" /> Purchase Orders, Delivery &amp; GRN Traceability
                      </h4>
                      {selectedDetailItem.pos.length > 0 ? (
                        <div className="space-y-3">
                          {selectedDetailItem.pos.map((po) => (
                            <div
                              key={po.po_number}
                              className="p-3.5 bg-gray-50 dark:bg-gray-800/50 border border-gray-200 dark:border-gray-700/60 rounded-xl space-y-2.5"
                            >
                              <div className="flex items-start justify-between gap-2 flex-wrap">
                                <div>
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <span className="font-black text-xs text-gray-900 dark:text-white">
                                      {po.po_number}
                                    </span>
                                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded border ${getPoStatusBadgeClass(po.status)}`}>
                                      {po.status}
                                    </span>
                                  </div>
                                  <p className="text-[11px] text-gray-500 mt-0.5">
                                    Vendor: <span className="font-bold text-gray-700 dark:text-gray-300">{po.vendor}</span>
                                    {" "}&bull; PO Date: {po.po_date || "N/A"}
                                    {po.po_released_date && (
                                      <> &bull; Released: <span className="font-semibold text-emerald-700 dark:text-emerald-400">{po.po_released_date}</span></>
                                    )}
                                  </p>
                                </div>
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200">
                                    Ordered: {po.promised_qty} {selectedDetailItem.uom}
                                  </span>
                                  {typeof po.received_qty === "number" && po.received_qty > 0 && (
                                    <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                                      Recv: {po.received_qty} {selectedDetailItem.uom}
                                    </span>
                                  )}
                                </div>
                              </div>

                              {/* Schedules Delivery Timeline */}
                              {po.schedules && po.schedules.length > 0 && (
                                <div className="space-y-1.5 pt-2 border-t border-gray-200 dark:border-gray-700">
                                  <span className="text-[10px] uppercase font-bold text-gray-400 block">
                                    Delivery Schedule Milestone(s):
                                  </span>
                                  {po.schedules.map((s, sIdx) => (
                                    <div
                                      key={sIdx}
                                      className="flex items-center justify-between gap-2 flex-wrap p-2 rounded-lg bg-white dark:bg-gray-900 border border-gray-100 dark:border-gray-800 text-[11px]"
                                    >
                                      <div>
                                        <span className="font-bold text-gray-900 dark:text-white">
                                          {s.delivery_label || `Part ${s.part_no}`}: {s.planned_qty} {selectedDetailItem.uom}
                                        </span>
                                        <span className="text-gray-400 ml-2">
                                          (Recv: {s.received_qty} &bull; Pending: {s.pending_qty})
                                        </span>
                                        {s.gate_entry_no && (
                                          <span className="ml-2 px-1.5 py-0.2 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                                            {s.gate_entry_no}
                                          </span>
                                        )}
                                      </div>
                                      <div className="flex items-center gap-2">
                                        <span className="text-gray-500">
                                          Due: {s.receiving_date || s.planned_dispatch_date || "TBD"}
                                        </span>
                                        <span
                                          className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                            s.status === "Completed" || s.status === "Inward Received"
                                              ? "bg-emerald-100 text-emerald-800"
                                              : s.status === "In-Transit"
                                              ? "bg-blue-100 text-blue-800"
                                              : s.status === "Delayed"
                                              ? "bg-rose-100 text-rose-800"
                                              : "bg-amber-100 text-amber-800"
                                          }`}
                                        >
                                          {s.status}
                                        </span>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              )}

                              {/* Gate Entry / GRN / Purchase Booking Receipts */}
                              {po.receipts && po.receipts.length > 0 && (
                                <div className="space-y-1.5 pt-2 border-t border-gray-200 dark:border-gray-700">
                                  <span className="text-[10px] uppercase font-bold text-gray-400 block">
                                    Receiving, GRN &amp; Booking Traceability:
                                  </span>
                                  {po.receipts.map((rc, rIdx) => (
                                    <div
                                      key={rIdx}
                                      className="p-2 rounded-lg bg-emerald-50/50 dark:bg-emerald-950/20 border border-emerald-200/70 dark:border-emerald-900/50 text-[11px] flex items-center justify-between gap-2 flex-wrap"
                                    >
                                      <div className="flex items-center gap-2 flex-wrap">
                                        <span className="font-bold text-emerald-800 dark:text-emerald-300">
                                          Gate Entry: {rc.ge_no}
                                        </span>
                                        {rc.received_qty !== null && (
                                          <span className="text-gray-600 dark:text-gray-300 font-semibold">
                                            ({rc.received_qty} {selectedDetailItem.uom})
                                          </span>
                                        )}
                                        {rc.ge_date && <span className="text-gray-400">&bull; {rc.ge_date}</span>}
                                      </div>
                                      <div className="flex items-center gap-2 flex-wrap">
                                        {rc.grn_number && (
                                          <span className="px-2 py-0.5 rounded bg-teal-100 dark:bg-teal-900/50 text-teal-800 dark:text-teal-200 font-bold text-[10px]">
                                            GRN: {rc.grn_number}{rc.grn_date ? ` (${rc.grn_date})` : ""}
                                          </span>
                                        )}
                                        {rc.pb_number && (
                                          <span className="px-2 py-0.5 rounded bg-indigo-100 dark:bg-indigo-900/50 text-indigo-800 dark:text-indigo-200 font-bold text-[10px]">
                                            Booked: {rc.pb_number}{rc.pb_date ? ` (${rc.pb_date})` : ""}
                                          </span>
                                        )}
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="text-xs text-gray-400 italic">No Purchase Orders placed for this item yet.</p>
                      )}
                    </div>
                  </div>
                )}

                {activeDetailTab === "production" && (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="text-xs font-black uppercase text-gray-500 tracking-wider flex items-center gap-1.5">
                        <Factory size={13} className="text-amber-600" /> Production &amp; Inventory Tickets
                      </h4>
                      {selectedDetailItem.product_id && (
                        <button
                          type="button"
                          onClick={() => openPushToProductionModal([selectedDetailItem], "add_to_existing")}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold cursor-pointer"
                        >
                          <Plus size={12} /> Add to Active / Create Ticket
                        </button>
                      )}
                    </div>
                    {selectedDetailItem.production_tickets.length > 0 ? (
                      <div className="space-y-2">
                        {selectedDetailItem.production_tickets.map((tk) => (
                          <div
                            key={tk.ticket_id}
                            className="p-3 bg-gray-50 dark:bg-gray-800/50 border border-gray-200 dark:border-gray-700/60 rounded-xl space-y-1.5"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <Link
                                href={`/project-house/Tickets/${tk.ticket_id}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="font-black text-xs text-amber-900 dark:text-amber-300 hover:underline inline-flex items-center gap-1"
                              >
                                Ticket #{tk.ticket_id} &bull; {tk.project_name}
                                <ExternalLink size={11} className="opacity-70" />
                              </Link>
                              <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                                {tk.status}
                              </span>
                            </div>
                            <div className="flex items-center gap-3 text-[11px] text-gray-500 flex-wrap">
                              <span>Type: <strong className="text-gray-700 dark:text-gray-300">{tk.ticket_type}</strong></span>
                              <span>Dept: <strong className="text-gray-700 dark:text-gray-300">{tk.assigned_department}</strong></span>
                              <span>Target Qty: <strong>{tk.allocated_qty} {selectedDetailItem.uom}</strong></span>
                              <span>Completed: <strong>{tk.completion_qty || 0} {selectedDetailItem.uom}</strong></span>
                              <span>Deadline: <strong>{tk.deadline_date || "N/A"}</strong></span>
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs text-gray-400 italic">No Production or Inventory tickets logged for this SKU yet.</p>
                    )}
                  </div>
                )}

                {activeDetailTab === ("inventory" as any) && (
                  <div className="space-y-3">
                    <h4 className="text-xs font-black uppercase text-gray-500 tracking-wider mb-2 flex items-center gap-1.5">
                      <Boxes size={13} className="text-purple-600" /> Formulated BOM Raw Materials
                    </h4>
                    <div className="space-y-2">
                      {selectedDetailItem.bom_components?.map((sub, sIdx) => (
                        <div
                          key={sIdx}
                          className="p-3.5 bg-gray-50 dark:bg-gray-800/50 border border-gray-200 dark:border-gray-700/60 rounded-xl flex items-center justify-between gap-3 text-xs"
                        >
                          <div>
                            <div className="flex items-center gap-1.5">
                              <span className="font-bold text-gray-900 dark:text-white">{sub.sku}</span>
                              <span className="text-[8px] font-black uppercase px-1.5 py-0.2 rounded bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                                {sub.type === "raw_material" ? "RM" : sub.type}
                              </span>
                            </div>
                            <p className="text-[11px] text-gray-500 dark:text-gray-400">{sub.name}</p>
                          </div>
                          <div className="flex items-center gap-4 shrink-0">
                            <span className="text-[11px] font-bold text-gray-600 dark:text-gray-300">
                              Ratio: <strong>{sub.bom_qty} {sub.uom}</strong>
                            </span>
                            <span className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                              Stock: <strong>{sub.available_stock} {sub.uom}</strong>
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* ── SEND LINKED SKU(S) TO PRODUCTION / INVENTORY TICKET MODAL ── */}
      <SendSkusToProductionTicketModal
        open={Boolean(prodPushSkus && prodPushSkus.length > 0)}
        onOpenChange={(val) => {
          if (!val) setProdPushSkus(null);
        }}
        npdTicketId={ticketId}
        npdTicketName={ticketName}
        defaultDeadline={ticketDeadline}
        defaultOwnerId={ticketOwnerId}
        initialSkus={prodPushSkus || []}
        initialMode={prodPushMode}
        onCompleted={() => {
          setProdPushSkus(null);
          setSelectedSkusForTask([]);
          refetch();
          queryClient.invalidateQueries({ queryKey: ["npd-active-production-tickets"] });
        }}
      />
    </div>
  );
}
