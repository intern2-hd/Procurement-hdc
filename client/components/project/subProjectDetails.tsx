"use client";
import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { User } from "@/middleware/models/User";
import { Product } from "@/middleware";
import {
  Package,
  Clock,
  PlusCircle,
  ArrowLeftRight,
  Eye,
  List,
  Pencil,
  Icon,
  History,
  Calendar,
  FileDown,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { formatDistanceToNow } from "date-fns";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import SkuQtyEditor from "./SkuQtyEditor";
import { TicketServices } from "@/middleware/services/project-house/ticketServices";
import { OpenAPI } from "@/middleware/core/OpenAPI";
import { ExportOrderServices } from "@/middleware/services/project-house/ExportOrderServices";
import { TicketBifurcation } from "@/middleware/models/project-house/ticketBifurcation";
import { InventoryService } from "@/middleware/services/procurement/InventoryService";
import { toast } from "sonner";

import { SkuAllocationModal } from "@/components/project/skuAllocationModel";

import dynamic from "next/dynamic";

const BlinkitSection = dynamic(
  () => import("@/components/project/BlinkitFileSection"),
  {
    loading: () => <p className="text-gray-400">Loading Blinkit module...</p>,
    ssr: false,
  },
);

const AmazonFBASection = dynamic(
  () => import("@/components/project/AmazonFbaFileSection"),
  {
    loading: () => <p className="text-gray-400">Loading Amazon FBA module...</p>,
    ssr: false,
  },
);

const PmnSection = dynamic(() => import("@/components/project/Pmn-Section"), {
  loading: () => <p className="text-gray-400">Loading PMN section</p>,
  ssr: false,
});

const CustomizationSection = dynamic(
  () => import("@/components/project/CustomizationSection"),
  {
    loading: () => <p className="text-gray-400">Loading Customization section</p>,
    ssr: false,
  },
);

const HamleysSection = dynamic(
  () => import("@/components/project/HamleysFileSection"),
  {
    loading: () => <p className="text-gray-400">Loading Hamleys section</p>,
    ssr: false,
  },
);

const BroadwaySection = dynamic(
  () => import("@/components/project/BroadwayFileSection"),
  {
    loading: () => <p className="text-gray-400">Loading Broadway section</p>,
    ssr: false,
  },
);

const AzaFashionSection = dynamic(
  () => import("@/components/project/AzaFashionFileSection"),
  {
    loading: () => <p className="text-gray-400">Loading Aza Fashion section</p>,
    ssr: false,
  },
);

const ExportsSection = dynamic(() => import("@/components/project/ExportsOrders"), {
  loading: () => <p className="text-gray-400">Loading Exports-Order section</p>,
  ssr: false,
});

const SwiggyPOSection = dynamic(
  () => import("@/components/project/SwiggyPOSection"),
  {
    loading: () => (
      <p className="text-gray-400">
        Loading Swiggy PO section
      </p>
    ),
    ssr: false,
  },
);

const MyntraSjitPOSection = dynamic(
  () => import("@/components/project/MyntraSjitPOSection"),
  {
    loading: () => <p className="text-gray-400">Loading Myntra-Sjit PO section...</p>,
    ssr: false,
  },
);

const CartonPackagingSection = dynamic(
  () => import("@/components/project/CartonPackagingSection"),
  {
    loading: () => <p className="text-gray-400">Loading Carton Packaging section...</p>,
    ssr: false,
  },
);


// --- Interfaces ---
interface TicketAndSubTickets {
  project_id: number;
  project_name: string;
  owner_id: number;
  requester_id: number;
  parent_id: number | null;
  status: string;
  channel: string;
  deadline_date: string;
  remarks: string;
  ticket_type: string;
  created_at: string;
  completion_date: string;
  start_date: string;
  activity_log?: string | null;
  revised_deadline?: string | null;
  status_remarks?: string | null;
  is_locked?: boolean | number;
  assigned_department?: string | null;
  tally_voucher_no?: string | null;
  skus: {
    sku_id: number;
    sku_name: string;
    qty: number;
    completion_qty: number;
    image_url?: string;
  }[];
  sub_tickets: TicketAndSubTickets[];
}

interface SubProjectDetailsProps {
  subTickets: TicketAndSubTickets;
  allUsers: User[];
  allSkus: Product[];
  onRefresh?: () => void;
}

interface SkuQty {
  sku_id: number;
  qty: number;
}

interface UniqueSku {
  name: string;
  imageUrl: string | null;
}

interface AllocationSku {
  sku_id: number;
  sku_name: string;
  parent_qty: number;
  inventory: number;
  // Map to store current allocated quantity for each sub-ticket
  sub_ticket_allocations: Map<number, number>;
}

// --- Helpers ---
const getStatusVariant = (
  status: string,
): "default" | "secondary" | "destructive" | "outline" => {
  if (status === "Completed") return "default"; // Use default for success if no success variant
  if (status === "In-Progress") return "default";
  if (status === "New" || status === "raised") return "secondary";
  if (status === "Cancelled") return "destructive";
  return "outline";
};

const getUserName = (id: number | null, allUsers: User[]) => {
  if (!id) return "Unassigned";
  const user = allUsers.find((u) => u.id === id);
  if (user?.name) return user.name;
  if (user?.email) return user.email.split("@")[0];
  return `User#${id}`;
};

const getSkuName = (skuId: number, allSkus: Product[], fallbackName?: string) => {
  if (!skuId) return "SKU N/A";
  if (fallbackName) return fallbackName;
  const product = allSkus.find((p) => p.id === skuId);
  if (product?.sku) return product.sku;
  return `SKU#${skuId}`;
};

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

const getCurrencySymbol = (currency?: string) => {
  if (!currency) return "$";
  const c = currency.toUpperCase().trim();
  if (c === "USD" || c === "$") return "$";
  if (c === "EUR" || c === "€") return "€";
  if (c === "GBP" || c === "£") return "£";
  if (c === "INR" || c === "₹") return "₹";
  return currency;
};

const formatDate = (dateString: string) => {
  if (!dateString) return "—";
  try {
    return new Date(dateString).toLocaleDateString("en-GB", {
      day: "2-digit",
      month: "short",
      year: "2-digit",
    });
  } catch {
    return "Invalid";
  }
};

/**
 * 🎨 Improved Progress Circle Cell
 */
const QtyMatrixCell: React.FC<{
  qty: number;
  completion_qty: number;
  deadline: string;
  inventoryQty: number;
}> = ({ qty, completion_qty, deadline, inventoryQty }) => {
  const totalRequired = qty || 0;
  const completed = completion_qty || 0;
  const progress = totalRequired > 0 ? completed / totalRequired : 0;
  const isDeadlinePassed = new Date() > new Date(deadline) && progress < 1;

  let borderColor = "border-yellow-600";
  let bgColor = "bg-yellow-400";

  if (progress >= 1) {
    borderColor = "border-green-600";
    bgColor = "bg-green-500";
  } else if (progress > 0.5) {
    borderColor = "border-blue-600";
    bgColor = "bg-blue-400";
  } else if (progress > 0) {
    borderColor = "border-orange-600";
    bgColor = "bg-orange-400";
  }

  if (isDeadlinePassed && progress < 1) {
    borderColor = "border-red-800";
    bgColor = "bg-red-600";
  }

  return (
    <div className="flex flex-col justify-center items-center py-2">
      <div
        className={`w-12 h-12 sm:w-14 sm:h-14 rounded-full border-4 ${borderColor} ${bgColor} flex items-center justify-center shadow-md transition-all hover:scale-105`}
      >
        <span className="text-white font-bold text-xs sm:text-sm select-none">
          {completed}/{totalRequired}
        </span>
      </div>

      <div className="text-[10px] sm:text-xs font-semibold mt-1 text-gray-700 dark:text-gray-200">
        Inventory Stock: {inventoryQty}
      </div>
    </div>
  );
};

/**
 * 💎 Refined SKU Matrix Component
 */
const ProjectSkuMatrix: React.FC<{
  mainTicket: TicketAndSubTickets;
  allUsers: User[];
  skuLookup: (skuId: number) => string;
  inventoryData?: Map<number, number>;
}> = ({ mainTicket, allUsers, skuLookup, inventoryData = new Map() }) => {
  const columns = useMemo(() => {
    const mainCol = {
      id: mainTicket.project_id,
      name: mainTicket.project_name,
      ownerName: getUserName(mainTicket.owner_id, allUsers),
      requesterName: getUserName(mainTicket.requester_id, allUsers),
      deadline: mainTicket.deadline_date,
      isMain: true,
    };

    const subCols = (mainTicket.sub_tickets || []).map((ticket) => ({
      id: ticket.project_id,
      name: ticket.project_name,
      ownerName: getUserName(ticket.owner_id, allUsers),
      requesterName: getUserName(ticket.requester_id, allUsers),
      deadline: ticket.deadline_date,
      isMain: false,
    }));

    return [mainCol, ...subCols];
  }, [mainTicket, allUsers]);

  const cellData = useMemo(() => {
    const dataMap: Record<
      string,
      Record<
        number,
        { qty: number; completion_qty: number; deadline: string; sku_id: number }
      >
    > = {};
    const allSkusMap = new Map<string, { imageUrl: string | null; id: number }>();

    const processSkus = (ticket: TicketAndSubTickets) => {
      const ticketId = ticket.project_id;
      const deadline = ticket.deadline_date;

      (ticket.skus || []).forEach((sku) => {
        const skuName = sku.sku_name || skuLookup(sku.sku_id);
        const skuId = sku.sku_id;
        const imageUrl = (sku as any).image_url;

        if (!allSkusMap.has(skuName)) {
          allSkusMap.set(skuName, { imageUrl: imageUrl || null, id: skuId });
        }

        if (!dataMap[skuName]) dataMap[skuName] = {};
        dataMap[skuName][ticketId] = {
          qty: sku.qty,
          completion_qty: sku.completion_qty,
          deadline,
          sku_id: skuId,
        };
      });
    };

    processSkus(mainTicket);
    (mainTicket.sub_tickets || []).forEach(processSkus);

    return {
      dataMap,
      uniqueSkus: Array.from(allSkusMap.entries())
        .map(([name, { imageUrl, id }]) => ({ name, imageUrl, id }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    };
  }, [mainTicket, skuLookup]);

  const { dataMap, uniqueSkus } = cellData;
  if (uniqueSkus.length === 0) return null;

  return (
    <div className="mt-10">
      <div className="relative overflow-auto max-h-[600px] rounded-2xl border border-gray-300 dark:border-gray-700 shadow-md bg-white dark:bg-gray-900">
        {/* 1. Use 'border-separate' instead of 'border-collapse'.
          2. Use 'border-spacing-0' to keep borders aligned.
      */}
        <table className="w-full min-w-[800px] text-sm border-separate border-spacing-0">
          <thead>
            <tr>
              {/* 2. Corner Cell: Highest z-index (50) and sticky in both directions */}
              <th className="sticky left-0 top-0 z-50 bg-gray-200 dark:bg-gray-800 p-3 border-r border-b font-bold text-left text-zinc-900 dark:text-zinc-100">
                SKU Name
              </th>

              {/* 3. Top Headers: Sticky top only */}
              {columns.map((col) => (
                <th
                  key={col.id}
                  className="sticky top-0 z-30 p-2 bg-gray-100 dark:bg-gray-800 text-center border-r border-b whitespace-nowrap"
                >
                  <div className="flex flex-col text-center space-y-0.5">
                    <span className="font-bold text-sm text-zinc-900 dark:text-zinc-100">
                      {col.name}
                    </span>
                    <span className="text-[10px] text-gray-500 font-medium leading-none">
                      Owner: {col.ownerName}
                    </span>
                    <span className="text-[10px] text-gray-500 leading-none">
                      Req: {col.requesterName}
                    </span>
                    <span className="text-[11px] font-bold text-red-600 bg-red-50 dark:bg-red-900/20 rounded mt-1">
                      {formatDate(col.deadline)}
                    </span>
                  </div>
                </th>
              ))}
            </tr>
          </thead>

          <tbody>
            {uniqueSkus.map((sku) => (
              <tr key={sku.name}>
                {/* 4. Left Column: Sticky left only with z-index 20 */}
                <td className="sticky left-0 z-20 bg-gray-50 dark:bg-zinc-900 p-3 font-semibold border-r border-b text-zinc-800 dark:text-zinc-200 shadow-[2px_0_5px_-2px_rgba(0,0,0,0.1)]">
                  {sku.name}
                </td>

                {columns.map((col) => {
                  const data = dataMap[sku.name]?.[col.id];
                  const inventoryQty = inventoryData.get(sku.id) ?? 0;

                  return (
                    <td
                      key={col.id}
                      className="border-r border-b text-center align-middle p-2 bg-white dark:bg-gray-900"
                    >
                      {data ? (
                        <QtyMatrixCell
                          qty={data.qty}
                          completion_qty={data.completion_qty}
                          deadline={data.deadline}
                          inventoryQty={inventoryQty}
                        />
                      ) : (
                        <span className="text-gray-400 text-xs">—</span>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

// --- END: SKU MATRIX COMPONENTS (NEW BLOCK) ---

// --- Main Component ---
export default function SubProjectDetails({
  subTickets,
  allUsers,
  allSkus,
  onRefresh,
}: SubProjectDetailsProps) {
  const mainTicket = subTickets;
  const children = mainTicket?.sub_tickets || [];

  // Dialog states
  const [skuViewDialogOpen, setSkuViewDialogOpen] = useState(false);
  const [completionViewDialogOpen, setCompletionViewDialogOpen] = useState(false);
  const [viewSkus, setViewSkus] = useState<any[]>([]);
  const [viewTicketId, setViewTicketId] = useState<number | null>(null);

  const [skuDialogOpen, setSkuDialogOpen] = useState(false);
  const [editingSkus, setEditingSkus] = useState<SkuQty[]>([]);
  const [selectedTicketId, setSelectedTicketId] = useState<number | null>(null);

  const [inventoryData, setInventoryData] = useState<Map<number, number>>(
    new Map(),
  );

  const [skuAllocationDialogOpen, setSkuAllocationDialogOpen] = useState(false);
  const [skuAllocationData, setSkuAllocationData] = useState<AllocationSku[]>([]);

  // Activity History State
  const [logDialogOpen, setLogDialogOpen] = useState(false);
  const [selectedLogs, setSelectedLogs] = useState<string | null>(null);
  const [logTicketId, setLogTicketId] = useState<number | null>(null);
  const [deadlineUpdating, setDeadlineUpdating] = useState<number | null>(null);
  const [pendingDeadlines, setPendingDeadlines] = useState<Record<number, string>>(
    {},
  );

  // ✅ Export Order Form Data state
  const [exportOrderData, setExportOrderData] = useState<any>(null);
  const [exportOrderLoading, setExportOrderLoading] = useState(false);

  const hasBlinkit =
    mainTicket.channel?.toLowerCase() === "blinkit" ||
    children.some((t) => t.channel?.toLowerCase() === "blinkit");

  const hasAmazonFBA =
    mainTicket.channel?.toLowerCase() === "amazon-fba" ||
    children.some((t) => t.channel?.toLowerCase() === "amazon-fba");

  const hasPmn =
    mainTicket.ticket_type?.toLowerCase() === "pmn" ||
    mainTicket.ticket_type === "PMN-Customer-Query";

  const hasHamleys =
    mainTicket.channel?.toLowerCase() === "hamleys-stores" ||
    children.some((t) => t.channel?.toLowerCase() === "hamleys-stores");

  const hasBroadway =
    mainTicket.channel?.toLowerCase() === "broadway" ||
    children.some((t) => t.channel?.toLowerCase() === "broadway");

  const hasAzaFashion =
    mainTicket.channel?.toLowerCase() === "aza-fashion" ||
    children.some((t) => t.channel?.toLowerCase() === "aza-fashion");

  const hasCustomization =
    mainTicket.ticket_type?.toLowerCase() === "customization" ||
    children.some((t) => t.ticket_type?.toLowerCase() === "customization") ||
    mainTicket.ticket_type?.toLowerCase() === "customization-customer-query";

  const hasExportsOrder =
    ["export-orders", "exports-exclusive"].includes(mainTicket.channel?.toLowerCase() || "") ||
    children.some((t) => ["export-orders", "exports-exclusive"].includes(t.channel?.toLowerCase() || ""));


  //Swiggy 
  const hasSwiggy =
    mainTicket.channel?.toLowerCase() === "swiggy" || // Changed to lowercase 'e'
    children.some((t) => t.channel?.toLowerCase() === "swiggy");

  // Myntra-Sjit
  const hasMyntraSjit =
    mainTicket.channel?.toLowerCase() === "myntra-sjit" ||
    children.some((t) => t.channel?.toLowerCase() === "myntra-sjit");


  // helper method to give data

  const prepareAllocationData = () => {
    const parentSkus = mainTicket.skus;
    const subTickets = mainTicket.sub_tickets || [];

    const allSkusMap = new Map<number, AllocationSku>();

    // 1. Process Parent SKUs (Base Data)
    parentSkus.forEach((s) => {
      const skuId = s.sku_id;
      const skuName = skuLookup(skuId);
      const inventory = inventoryData.get(skuId) ?? 0;

      allSkusMap.set(skuId, {
        sku_id: skuId,
        sku_name: skuName,
        parent_qty: s.qty,
        inventory: inventory,
        sub_ticket_allocations: new Map(), // Initialize map for sub-ticket allocation
      });
    });

    subTickets.forEach((subT) => {
      const subTId = subT.project_id;
      (subT.skus || []).forEach((subTSku) => {
        const skuId = subTSku.sku_id;
        const allocation = subTSku.qty; // Sub-ticket's current requested quantity

        if (allSkusMap.has(skuId)) {
          allSkusMap.get(skuId)?.sub_ticket_allocations.set(subTId, allocation);
        }
        // Note: SKUs requested in sub-tickets but not parent are ignored here
        // as per the requirement to manage parent SKUs.
      });
    });

    setSkuAllocationData(Array.from(allSkusMap.values()));
  };

  const formatDate = (dateString: string | null | undefined): string => {
    if (!dateString) return "N/A";
    try {
      return new Date(dateString).toLocaleDateString("en-GB");
    } catch {
      return dateString;
    }
  };

  const skuLookup = (skuId: number) => {
    const product = allSkus.find((p) => p.id === skuId);
    return product?.sku || `SKU#${skuId}`;
  };

  const handleViewSkus = (ticket: TicketAndSubTickets, isCompletion = false) => {
    setViewSkus(ticket.skus);
    setViewTicketId(ticket.project_id);
    if (isCompletion) setCompletionViewDialogOpen(true);
    else setSkuViewDialogOpen(true);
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

  const handleEditSkus = (ticket: any) => {
    setSelectedTicketId(ticket.project_id);
    const skusArray = Array.isArray(ticket.skus)
      ? ticket.skus
      : ticket.sku_id
        ? [{ sku_id: ticket.sku_id, qty: ticket.qty || 0 }]
        : [];
    setEditingSkus(skusArray);
    setSkuDialogOpen(true);
  };

  const handleSaveSkus = async (values: SkuQty[]) => {
    if (!selectedTicketId) return;
    try {
      await TicketServices.updateTicketSkus(selectedTicketId, values);
      if (onRefresh) {
        await onRefresh();
      }
      setSkuDialogOpen(false);
    } catch (error) {
      console.error("❌ Error updating SKUs", error);
    }
  };

  const handleUpdateRevisedDeadline = async (ticketId: number) => {
    const newDate = pendingDeadlines[ticketId];
    if (!newDate) return;

    // Parent Deadline Guard (for subtickets)
    if (ticketId !== subTickets.project_id) {
      const parentDeadline = toISODate(
        subTickets.revised_deadline || subTickets.deadline_date,
      );
      if (newDate > parentDeadline) {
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

  useEffect(() => {
    if (!allSkus?.length) return;

    const map = new Map<number, number>();

    allSkus.forEach((p) => {
      // p.sku is SAME STRING as backend
      // p.available_stock you just exposed from flask
      if (p.id) map.set(p.id, p.available_stock ?? 0);
    });

    setInventoryData(map);
    console.log("Inventory Data:", map);
  }, [allSkus]);

  // helper
  const getInventoryQty = (skuId: number): number => {
    return inventoryData.get(skuId) ?? 0;
  };

  const handleDownloadExcel = async (ticketId: number) => {
    try {
      const token = localStorage.getItem("token");
      const headers: HeadersInit = {};
      if (token) {
        headers["Authorization"] = `Bearer ${token}`;
      }

      const response = await fetch(
        `${OpenAPI.BASE}/project/ticket/generate-sku-excel?project_id=${ticketId}`,
        {
          method: "GET",
          headers,
        },
      );

      if (!response.ok) {
        throw new Error("Failed to download Excel");
      }

      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `ticket_${ticketId}_skus.xlsx`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.URL.revokeObjectURL(url);
      toast.success("Excel downloaded successfully!");
    } catch (error) {
      console.error("Excel download failed:", error);
      toast.error("Failed to download Excel file");
    }
  };

  const handleExportVinculumAdj = async (ticketId: number) => {
    try {
      const response = await TicketServices.exportVinculumAdj(ticketId); // force reload
      console.log("chekcing api", response)
      const url = window.URL.createObjectURL(response);
      // Open the object URL in a new tab. The browser will handle the download.
      window.open(url, "_blank");

      // Revoke the object URL after a short delay
      setTimeout(() => window.URL.revokeObjectURL(url), 5000);
      toast.success("Vinculum Adj. downloaded successfully!");
    } catch (error) {
      console.error("Vinculum Adj download failed:", error);
      toast.error("Failed to download Vinculum Adj file");
    }
  };

  // ✅ Fetch export order form data when ticket is export-orders
  useEffect(() => {
    if (!hasExportsOrder || !mainTicket.project_id) return;
    setExportOrderLoading(true);
    ExportOrderServices.getExportOrderItems(mainTicket.project_id)
      .then((res: any) => {
        const data = res?.data || res;
        setExportOrderData(data);
      })
      .catch((e: any) => {
        console.error("Failed to load export order data", e);
      })
      .finally(() => setExportOrderLoading(false));
  }, [hasExportsOrder, mainTicket.project_id]);

  return (
    <div className="p-6 space-y-8 bg-gray-50 dark:bg-gray-900 min-h-screen transition-colors duration-300">
      {/* Header */}
      <div className="flex justify-between items-center">
        <h1 className="text-3xl font-bold text-gray-900 dark:text-white border-b pb-3">
          Project Details: {mainTicket.project_name} (#{mainTicket.project_id})
        </h1>
        <div className="flex space-x-3">
          {mainTicket.ticket_type === "Bulk" &&
            ["Blinkit", "Hamleys", "Amazon-Fba"].includes(
              mainTicket.channel || "",
            ) && (
              <Button
                onClick={() => handleExportVinculumAdj(mainTicket.project_id)}
                className="bg-indigo-600 hover:bg-indigo-700 text-white flex items-center"
              >
                <FileDown className="h-4 w-4 mr-1" /> Export Vinculum Adj.
              </Button>
            )}
          <Button
            onClick={() => handleDownloadExcel(mainTicket.project_id)}
            className="bg-emerald-600 hover:bg-emerald-700 text-white flex items-center"
          >
            <FileDown className="h-4 w-4 mr-1" /> Export Excel
          </Button>
          <Link href={`/project-house/add-sub-ticket/${mainTicket.project_id}`}>
            <Button className="bg-green-600 hover:bg-green-700 text-white">
              <PlusCircle className="h-4 w-4 mr-1" /> Add Sub-Ticket
            </Button>
          </Link>
          <Link href={`/project-house/sub_project/`}>
            <Button
              variant="outline"
              className="text-blue-500 border-blue-500 hover:bg-blue-900/20"
            >
              <ArrowLeftRight className="h-4 w-4 mr-1" /> Sub Project Page
            </Button>
          </Link>
        </div>
      </div>

      {/* Main Ticket Overview */}
      <Card className="shadow-lg border-l-4 border-l-blue-500 dark:bg-gray-800 rounded-2xl">
        <CardHeader className="flex justify-between items-center">
          <CardTitle className="text-2xl text-blue-400 flex items-center">
            <Package className="mr-2 h-6 w-6" />
            Main Project Overview
          </CardTitle>
          <Badge
            variant={getStatusVariant(mainTicket.status)}
            className="px-3 py-1"
          >
            {mainTicket.status}
          </Badge>
        </CardHeader>
        <CardContent className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-4">
          <div>
            <p className="text-sm text-gray-400">Owner</p>
            <p className="text-lg font-semibold text-gray-500">
              {getUserName(mainTicket.owner_id, allUsers)}
            </p>
          </div>
          <div>
            <p className="text-sm text-gray-400">Requester</p>
            <p className="text-lg font-semibold text-gray-500">
              {getUserName(mainTicket.requester_id, allUsers)}
            </p>
          </div>
          <div>
            <p className="text-sm text-gray-400">Deadline</p>
            <p className="text-lg font-semibold text-gray-500 flex items-center">
              <Clock className="h-4 w-4 mr-1 text-red-500" />
              {formatDate(mainTicket.deadline_date)}
            </p>
          </div>
          <div className="md:col-span-3">
            <p className="text-sm text-gray-400">Remarks</p>
            <p className="text-base italic text-gray-700 dark:text-gray-300">
              {mainTicket.remarks || "No remarks provided."}
            </p>
          </div>
          <div className="md:col-span-3">
            <p className="text-sm text-gray-500">Completion-Remarks</p>
            <p className="text-base italic text-gray-700 dark:text-gray-300">
              {mainTicket.status_remarks || "No remarks provided."}
            </p>
          </div>

          <div>
            <p className="text-sm text-gray-400">Start-date</p>
            <p className="text-lg font-semibold text-gray-500 flex items-center">
              <Clock className="h-4 w-4 mr-1 text-red-500" />
              {formatDate(mainTicket.start_date)}
            </p>
          </div>
          <div>
            <p className="text-sm text-gray-400">Completion-date</p>
            <p className="text-lg font-semibold text-gray-500 flex items-center">
              <Clock className="h-4 w-4 mr-1 text-red-500" />
              {formatDate(mainTicket.completion_date)}
            </p>
          </div>
        </CardContent>
      </Card>

      <ProjectSkuMatrix
        mainTicket={mainTicket}
        allUsers={allUsers}
        skuLookup={skuLookup}
        inventoryData={inventoryData}
      />

      {/* Subtickets Table */}
      <div className="mt-8">
        <h2 className="text-2xl font-bold text-gray-900 dark:text-white mb-4">
          Sub-Tickets ({children.length})
        </h2>
        {children.length > 0 && (
          <Button
            variant="default"
            className="bg-purple-600 hover:bg-purple-700 text-white"
            onClick={() => {
              // Assuming prepareAllocationData() and setSkuAllocationDialogOpen() are defined in the component
              prepareAllocationData();
              setSkuAllocationDialogOpen(true);
            }}
          >
            <ArrowLeftRight className="h-4 w-4 mr-1" /> Manage SKU Allocation
          </Button>
        )}

        {children.length === 0 ? (
          <div className="text-center py-10 border-dashed border-2 rounded-2xl dark:border-gray-700 dark:text-gray-400 bg-gray-100/40 dark:bg-gray-800/40 mt-4">
            <p>No sub-tickets yet.</p>
            <Link href={`/project-house/add-sub-ticket/${mainTicket.project_id}`}>
              <Button
                variant="outline"
                className="mt-4 border-green-600 text-green-600 hover:bg-green-900/20"
              >
                <PlusCircle className="mr-2 h-4 w-4" /> Add New Sub-Ticket
              </Button>
            </Link>
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border dark:border-gray-700">
            <Table>
              <TableHeader>
                <TableRow className="bg-gray-100 dark:bg-gray-800/60 text-gray-900 dark:text-gray-200">
                  <TableHead>Actions</TableHead>
                  <TableHead>ID</TableHead>
                  <TableHead>Ticket Type</TableHead>
                  <TableHead>Department</TableHead>
                  <TableHead>Project Name</TableHead>
                  <TableHead>Requester</TableHead>
                  <TableHead>Owner</TableHead>
                  <TableHead>Raised On</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Deadline</TableHead>
                  <TableHead>SKU Metrics</TableHead>
                  <TableHead>SKU / Qty</TableHead>
                  <TableHead>Completion Qty</TableHead>
                  <TableHead>Remarks</TableHead>
                  <TableHead>Start-date</TableHead>
                  <TableHead>Completion-Date</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {children.map((ticket, i) => {
                  const skuCount = ticket.skus.length;
                  const totalQty = ticket.skus.reduce(
                    (sum, s) => sum + (s.qty || 0),
                    0,
                  );
                  const totalCompleted = ticket.skus.reduce(
                    (sum, s) => sum + (s.completion_qty || 0),
                    0,
                  );
                  return (
                    <TableRow
                      key={`${ticket.project_id}-${i}`}
                      className="hover:bg-gray-50 dark:hover:bg-gray-800 transition"
                    >
                      <TableCell>
                        <div className="flex gap-2">
                          <Link
                            href={`/project-house/sub_project/${ticket.project_id}`}
                          >
                            <Button
                              size="icon"
                              variant="ghost"
                              className="text-blue-600 dark:text-blue-400"
                              title="View"
                            >
                              <Eye className="h-4 w-4" />
                            </Button>
                          </Link>
                          <Link
                            href={`/project-house/add-sub-ticket/${ticket.project_id}`}
                          >
                            <Button
                              size="icon"
                              variant="ghost"
                              className="text-green-600 dark:text-green-400"
                              title="Add Sub-Ticket"
                            >
                              <PlusCircle className="h-4 w-4" />
                            </Button>
                          </Link>
                          <Button
                            size="icon"
                            variant="ghost"
                            className={cn(
                              "transition-colors",
                              ticket.activity_log
                                ? "text-blue-500 hover:text-blue-400 font-bold"
                                : "text-gray-500 hover:text-blue-400",
                            )}
                            title="View Activity History"
                            onClick={() => {
                              setSelectedLogs(ticket.activity_log || "");
                              setLogTicketId(ticket.project_id);
                              setLogDialogOpen(true);
                            }}
                          >
                            <History size={18} />
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            className="text-emerald-600 hover:text-emerald-500 dark:text-emerald-400 dark:hover:text-emerald-300"
                            title="Download SKU Excel"
                            onClick={() => handleDownloadExcel(ticket.project_id)}
                          >
                            <FileDown size={18} />
                          </Button>
                        </div>
                      </TableCell>

                      <TableCell>#{ticket.project_id}</TableCell>
                      <TableCell>{ticket.ticket_type}</TableCell>
                      <TableCell>{ticket.assigned_department || "N/A"}</TableCell>
                      <TableCell className="text-blue-500 dark:text-blue-400 font-medium">
                        {ticket.project_name}
                      </TableCell>
                      <TableCell>
                        {getUserName(ticket.requester_id, allUsers)}
                      </TableCell>
                      <TableCell>
                        {getUserName(ticket.owner_id, allUsers)}
                      </TableCell>
                      <TableCell>
                        {new Date(ticket.created_at).toLocaleDateString()}
                      </TableCell>
                      <TableCell>
                        <Badge variant={getStatusVariant(ticket.status)}>
                          {ticket.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="min-w-[150px]">
                        <div className="flex flex-col gap-1">
                          <div className="flex items-center gap-1 opacity-50">
                            <Clock size={10} className="text-gray-400" />
                            <span className="text-[9px] font-bold uppercase text-gray-400">
                              Orig:
                            </span>
                            <span className="text-[11px] font-mono">
                              {formatDate(ticket.deadline_date)}
                            </span>
                          </div>

                          <div className="relative group flex flex-col">
                            <div className="flex items-center gap-1">
                              <Calendar size={11} className="text-blue-400" />
                              <span className="text-[9px] font-black uppercase text-blue-400/80">
                                Rev:
                              </span>
                            </div>
                            <div className="flex flex-col gap-2">
                              <input
                                type="date"
                                value={
                                  pendingDeadlines[ticket.project_id] ||
                                  toISODate(ticket.revised_deadline)
                                }
                                disabled={deadlineUpdating === ticket.project_id}
                                className={cn(
                                  "bg-transparent border-b border-dashed border-gray-600 focus:border-blue-500 outline-none text-xs font-bold transition-all w-full py-0.5",
                                  isOverdue(
                                    pendingDeadlines[ticket.project_id] ||
                                    ticket.revised_deadline,
                                    ticket.status,
                                  )
                                    ? "text-red-500"
                                    : ticket.revised_deadline
                                      ? "text-blue-400"
                                      : "text-gray-300",
                                )}
                                onChange={(e) =>
                                  setPendingDeadlines((prev) => ({
                                    ...prev,
                                    [ticket.project_id]: e.target.value,
                                  }))
                                }
                              />

                              {pendingDeadlines[ticket.project_id] &&
                                pendingDeadlines[ticket.project_id] !==
                                toISODate(ticket.revised_deadline) && (
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    className="h-7 px-2 text-[10px] font-bold uppercase tracking-tight text-white bg-green-600 hover:bg-green-700 hover:text-white border-none shadow-sm transition-all"
                                    onClick={() =>
                                      handleUpdateRevisedDeadline(ticket.project_id)
                                    }
                                    disabled={
                                      deadlineUpdating === ticket.project_id
                                    }
                                  >
                                    {deadlineUpdating === ticket.project_id
                                      ? "Saving..."
                                      : "Save Deadline"}
                                  </Button>
                                )}
                            </div>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell>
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
                      </TableCell>

                      {/* SKU / Qty */}
                      <TableCell className="align-top min-w-[180px]">
                        <div className="flex flex-col space-y-2">
                          {/* Show only first SKU */}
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

                          {/* 👁 View More SKUs */}
                          {ticket.skus.length > 1 && (
                            <Button
                              size="xs"
                              variant="ghost"
                              className="text-blue-500 hover:text-blue-400 transition-all duration-150 text-xs self-start"
                              onClick={() => {
                                setViewSkus(ticket.skus);
                                setViewTicketId(ticket.project_id);
                                setSkuViewDialogOpen(true);
                              }}
                            >
                              +{ticket.skus.length - 1} more
                            </Button>
                          )}

                          {/* ✏️ Edit SKUs (optional future expansion) */}
                          <button
                            onClick={() => handleEditSkus(ticket)}
                            className="flex items-center gap-1 text-yellow-500 hover:text-yellow-400 transition-all duration-150 text-xs font-medium self-start"
                          >
                            <Pencil size={14} /> Add SKUs
                          </button>
                        </div>
                      </TableCell>

                      {/* Completion Qty */}
                      <TableCell className="text-green-600 dark:text-green-400">
                        <div>
                          <p>{totalCompleted}</p>
                          {skuCount > 1 && (
                            <Button
                              variant="link"
                              size="sm"
                              className="text-blue-500 p-0"
                              onClick={() => handleViewSkus(ticket, true)}
                            >
                              <List className="h-3 w-3 mr-1" /> View All
                            </Button>
                          )}
                        </div>
                      </TableCell>

                      <TableCell className="text-gray-800 dark:text-gray-400 max-w-[220px] align-top">
                        <div className="flex flex-col gap-1">
                          <p className="text-[10px] font-semibold text-gray-500 uppercase tracking-wider">
                            Remarks:
                          </p>
                          {ticket.remarks ? (
                            <p className="text-sm italic leading-snug text-gray-700 dark:text-gray-300">
                              {ticket.remarks}
                            </p>
                          ) : (
                            <span className="text-sm text-gray-400 italic">
                              No remarks provided
                            </span>
                          )}

                          {ticket.follow_on_remarks && (
                            <div className="mt-2 bg-blue-50/50 dark:bg-blue-900/10 p-2 rounded border border-blue-100 dark:border-blue-900">
                              <p className="text-[10px] font-bold text-blue-600 dark:text-blue-400 uppercase">
                                Latest Update:
                              </p>
                              <p className="text-xs text-gray-600 dark:text-gray-400">
                                {ticket.follow_on_remarks}
                              </p>
                            </div>
                          )}
                        </div>
                      </TableCell>
                      <TableCell>{formatDate(ticket.start_date)}</TableCell>
                      <TableCell>{formatDate(ticket.completion_date)}</TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </div>

      {/* ✳️ View All SKUs Modal (Total Qty) */}
      <Dialog open={skuViewDialogOpen} onOpenChange={setSkuViewDialogOpen}>
        <DialogContent className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl shadow-xl max-w-md">
          <DialogTitle className="text-base font-semibold text-gray-900 dark:text-gray-100 mb-2">
            All SKUs for Ticket #{viewTicketId}
            <span className="text-sm text-gray-500 dark:text-gray-400 ml-2">
              (Total: {viewSkus.length})
            </span>
          </DialogTitle>

          <div className="max-h-80 overflow-y-auto mt-3 space-y-2 pr-1">
            {viewSkus.map((s, i) => {
              // 💡 1. Find the full product object to get the image URL
              // This assumes 'allskus' is an array of product objects available in scope
              const productDetails = allSkus.find((sku) => sku.id === s.sku_id);
              const imageUrl = productDetails?.image_url;
              const hasImage = !!imageUrl;

              return (
                <div
                  key={i}
                  className="flex justify-between items-center bg-gray-50 dark:bg-gray-800 px-3 py-1.5 rounded-md text-xs border border-gray-200 dark:border-gray-700"
                >
                  <div className="flex items-center gap-3">
                    {hasImage ? (
                      <img
                        src={imageUrl}
                        alt={skuLookup(s.sku_id)} // Use SKU Name as alt text
                        className="w-7 h-7 rounded object-cover border border-gray-300 dark:border-gray-600 flex-shrink-0"
                      />
                    ) : (
                      // Placeholder when no image is available (optional)
                      <div className="w-7 h-7 rounded bg-gray-200 dark:bg-gray-700 flex items-center justify-center text-gray-500 dark:text-gray-400 text-xs flex-shrink-0">
                        {/* Assuming you have a basic icon component like Folder or Package */}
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
                    <span className="text-gray-700 dark:text-gray-200 truncate font-medium">
                      {skuLookup(s.sku_id)}
                    </span>
                  </div>
                  <span className="text-gray-900 dark:text-white font-semibold flex-shrink-0">
                    Qty: {s.qty}
                  </span>
                </div>
              );
            })}
          </div>

          <DialogFooter className="pt-4">
            <Button
              variant="secondary"
              onClick={() => setSkuViewDialogOpen(false)}
              className="w-full bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-800 dark:text-gray-100"
            >
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ✳️ View All SKUs Modal (Completion Qty) */}
      <Dialog
        open={completionViewDialogOpen}
        onOpenChange={setCompletionViewDialogOpen}
      >
        <DialogContent className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl shadow-xl max-w-md">
          <DialogTitle className="text-base font-semibold text-gray-900 dark:text-gray-100 mb-2">
            All SKUs (Completion) for Ticket #{viewTicketId}
            <span className="text-sm text-gray-500 dark:text-gray-400 ml-2">
              (Total: {viewSkus.length})
            </span>
          </DialogTitle>
          <div className="max-h-80 overflow-y-auto mt-3 space-y-2 pr-1">
            {viewSkus.map((s, i) => (
              <div
                key={i}
                className="flex justify-between items-center bg-gray-50 dark:bg-gray-800 px-3 py-1.5 rounded-md text-xs border border-gray-200 dark:border-gray-700"
              >
                <span className="text-gray-700 dark:text-gray-200 truncate">
                  {skuLookup(s.sku_id)}
                </span>
                <span className="text-green-600 dark:text-green-400 font-semibold">
                  {s.completion_qty}
                </span>
              </div>
            ))}
          </div>
        </DialogContent>
      </Dialog>

      {/* Existing SKU editor */}
      <SkuQtyEditor
        open={skuDialogOpen}
        onClose={() => setSkuDialogOpen(false)}
        allSkus={allSkus}
        initialValues={editingSkus}
        onSave={handleSaveSkus}
      />

      <SkuAllocationModal
        open={skuAllocationDialogOpen}
        onClose={() => setSkuAllocationDialogOpen(false)}
        data={skuAllocationData}
        mainTicket={mainTicket}
        subTickets={children}
        allSkus={allSkus}
        onRefresh={onRefresh}
        skuLookup={skuLookup}
        allUsers={allUsers}
      />
      {hasBlinkit && (
        <div className="mt-10 space-y-10">
          <BlinkitSection
            ticketId={mainTicket.project_id}
            allSkus={allSkus}
            ticketDeadline={mainTicket.deadline_date}
            onRefresh={onRefresh}
          />
          <CartonPackagingSection
            ticketId={mainTicket.project_id}
            channel="blinkit"
            allSkus={mainTicket.skus}
            projectName={mainTicket.project_name}
          />
        </div>
      )}

      {hasAmazonFBA && (
        <div className="mt-10 space-y-10">
          <AmazonFBASection ticketId={mainTicket.project_id} allSkus={allSkus} />
          <CartonPackagingSection
            ticketId={mainTicket.project_id}
            channel="amazon-fba"
            allSkus={mainTicket.skus}
            projectName={mainTicket.project_name}
          />
        </div>
      )}

      {hasPmn && (
        <div className="mt-10">
          <PmnSection ticketId={mainTicket.project_id} allSkus={allSkus} />
        </div>
      )}

      {hasHamleys && (
        <div className="mt-10 space-y-10">
          <HamleysSection
            ticketId={mainTicket.project_id}
            allSkus={allSkus}
            ticketDeadline={mainTicket.deadline_date}
          />
          <CartonPackagingSection
            ticketId={mainTicket.project_id}
            channel="hamleys-stores"
            allSkus={mainTicket.skus}
            projectName={mainTicket.project_name}
          />
        </div>
      )}

      {hasBroadway && (
        <div className="mt-10 space-y-10">
          <BroadwaySection
            ticketId={mainTicket.project_id}
            allSkus={allSkus}
            ticketDeadline={mainTicket.deadline_date}
          />
          <CartonPackagingSection
            ticketId={mainTicket.project_id}
            channel="broadway"
            allSkus={mainTicket.skus}
            projectName={mainTicket.project_name}
          />
        </div>
      )}

      {hasAzaFashion && (
        <div className="mt-10">
          <AzaFashionSection
            ticketId={mainTicket.project_id}
            ticketDeadline={mainTicket.deadline_date}
          />
        </div>
      )}



      {hasCustomization && (
        <div className="mt-10">
          <CustomizationSection
            ticketId={mainTicket.project_id}
            allSkus={allSkus}
            ticketDeadline={mainTicket.deadline_date}
          />
        </div>
      )}



      {hasSwiggy && (
        <div className="mt-10">
          <SwiggyPOSection
            ticketId={mainTicket.project_id}
          />
          <CartonPackagingSection
            ticketId={mainTicket.project_id}
            channel="swiggy"
            allSkus={allSkus}
          />
        </div>
      )}

      {hasMyntraSjit && (
        <div className="mt-10">
          <MyntraSjitPOSection ticketId={mainTicket.project_id} />
        </div>
      )}


      {hasExportsOrder && (
        <div className="mt-10">
          {/* ✅ Export Order Form Details Card */}
          {exportOrderLoading ? (
            <div className="flex items-center justify-center py-8">
              <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-orange-500"></div>
            </div>
          ) : exportOrderData && (exportOrderData.items?.length > 0 || exportOrderData.buyer_name) ? (
            <Card className="shadow-lg border-l-4 border-l-orange-500 dark:bg-gray-800 rounded-2xl mb-6">
              <CardHeader className="flex justify-between items-center">
                <CardTitle className="text-xl text-orange-500 flex items-center gap-2">
                  <Package className="h-5 w-5" />
                  Export Order Details
                </CardTitle>
                <div className="flex items-center gap-2">
                  {exportOrderData.external_order_number && (
                    <Badge variant="outline" className="text-orange-600 border-orange-400">
                      {exportOrderData.external_order_number}
                    </Badge>
                  )}
                  {exportOrderData.currency && (
                    <Badge variant="secondary" className="bg-orange-100 text-orange-800 dark:bg-orange-950/60 dark:text-orange-300 border border-orange-200 dark:border-orange-800 text-xs">
                      {exportOrderData.currency.toUpperCase()}
                    </Badge>
                  )}
                </div>
              </CardHeader>
              <CardContent className="space-y-6">
                {/* Customer / Address Info */}
                {(exportOrderData.buyer_name || exportOrderData.bill_address) && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="bg-gray-50 dark:bg-gray-900 rounded-xl p-4 border border-gray-100 dark:border-gray-700">
                      <h4 className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-3">Billing Details</h4>
                      <div className="space-y-1 text-sm">
                        {exportOrderData.buyer_name && <p className="font-semibold text-gray-900 dark:text-white">{exportOrderData.buyer_name}</p>}
                        {exportOrderData.bill_address && <p className="text-gray-500">{exportOrderData.bill_address}</p>}
                        {(exportOrderData.bill_city || exportOrderData.bill_state) && (
                          <p className="text-gray-500">
                            {[exportOrderData.bill_city, exportOrderData.bill_state, exportOrderData.bill_pincode].filter(Boolean).join(", ")}
                          </p>
                        )}
                        {exportOrderData.bill_country && <p className="text-gray-500">{exportOrderData.bill_country}</p>}
                        {exportOrderData.bill_phone && <p className="text-gray-400 text-xs">Phone: {exportOrderData.bill_phone}</p>}
                        {exportOrderData.bill_email && <p className="text-gray-400 text-xs">Email: {exportOrderData.bill_email}</p>}
                      </div>
                    </div>
                    <div className="bg-gray-50 dark:bg-gray-900 rounded-xl p-4 border border-gray-100 dark:border-gray-700">
                      <h4 className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-3">Shipping Details</h4>
                      <div className="space-y-1 text-sm">
                        {exportOrderData.ship_name && <p className="font-semibold text-gray-900 dark:text-white">{exportOrderData.ship_name}</p>}
                        {exportOrderData.ship_address && <p className="text-gray-500">{exportOrderData.ship_address}</p>}
                        {(exportOrderData.ship_city || exportOrderData.ship_state) && (
                          <p className="text-gray-500">
                            {[exportOrderData.ship_city, exportOrderData.ship_state].filter(Boolean).join(", ")}
                          </p>
                        )}
                        {exportOrderData.ship_country && <p className="text-gray-500">{exportOrderData.ship_country}</p>}
                        {exportOrderData.ship_phone && <p className="text-gray-400 text-xs">Phone: {exportOrderData.ship_phone}</p>}
                      </div>
                    </div>
                  </div>
                )}

                {/* SKU Items Table */}
                {exportOrderData.items?.length > 0 && (
                  <div>
                    <h4 className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-3">Order Items</h4>
                    <div className="overflow-x-auto rounded-xl border dark:border-gray-700">
                      <Table>
                        <TableHeader>
                          <TableRow className="bg-orange-50 dark:bg-orange-900/20">
                            <TableHead className="text-orange-700 dark:text-orange-300">SKU</TableHead>
                            <TableHead className="text-orange-700 dark:text-orange-300">Product</TableHead>
                            <TableHead className="text-center text-orange-700 dark:text-orange-300">Qty</TableHead>
                            <TableHead className="text-right text-orange-700 dark:text-orange-300">Price ({getCurrencySymbol(exportOrderData.currency)})</TableHead>
                            <TableHead className="text-right text-orange-700 dark:text-orange-300">Amount</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {exportOrderData.items.map((item: any, idx: number) => (
                            <TableRow key={idx} className="hover:bg-gray-50 dark:hover:bg-gray-800">
                              <TableCell className="font-mono font-semibold text-sm">
                                {item.sku_name || item.item_code || `SKU#${item.sku_id}`}
                              </TableCell>
                              <TableCell className="text-sm text-gray-500">{item.product_name || "—"}</TableCell>
                              <TableCell className="text-center font-semibold">{item.qty}</TableCell>
                              <TableCell className="text-right">{getCurrencySymbol(exportOrderData.currency)}{(item.price || 0).toFixed(2)}</TableCell>
                              <TableCell className="text-right font-bold">{getCurrencySymbol(exportOrderData.currency)}{(item.amount || 0).toFixed(2)}</TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>

                    {/* Summary */}
                    <div className="mt-4 flex justify-end">
                      <div className="bg-orange-50/50 dark:bg-orange-900/10 p-4 rounded-xl border border-orange-100 dark:border-orange-800 min-w-[280px]">
                        <div className="flex justify-between text-xs text-gray-500 mb-1">
                          <span>Items Subtotal:</span>
                          <span className="font-semibold">
                            {getCurrencySymbol(exportOrderData.currency)}
                            {exportOrderData.items.reduce((s: number, it: any) => s + (it.amount || 0), 0).toFixed(2)}
                          </span>
                        </div>
                        <div className="flex justify-between text-xs text-gray-500 mb-2">
                          <span>Courier Charges:</span>
                          <span className="font-semibold">
                            {getCurrencySymbol(exportOrderData.currency)}{(exportOrderData.courier_charges || 0).toFixed(2)}
                          </span>
                        </div>
                        <div className="flex justify-between text-sm font-black text-orange-700 dark:text-orange-400 border-t border-orange-100 dark:border-orange-800 pt-2">
                          <span>GRAND TOTAL:</span>
                          <span>
                            {getCurrencySymbol(exportOrderData.currency)}
                            {(
                              exportOrderData.items.reduce((s: number, it: any) => s + (it.amount || 0), 0) +
                              (exportOrderData.courier_charges || 0)
                            ).toFixed(2)}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          ) : null}

          <ExportsSection
            ticketId={mainTicket.project_id}
            allSkus={allSkus}
            ticketDeadline={mainTicket.deadline_date}
            channel={mainTicket.channel}
          />
        </div>
      )}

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
    </div>
  );
}
