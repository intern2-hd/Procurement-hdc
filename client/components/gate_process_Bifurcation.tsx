"use client";

import { useEffect, useState, useMemo, useCallback } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Table,
  TableHeader,
  TableRow,
  TableHead,
  TableBody,
  TableCell,
} from "@/components/ui/table";
import { GateEntryPointService } from "@/middleware/services/procurement/gateEntrypoint";
import { UsersService } from "@/middleware";
import { ProcurementPoProcessingInvoiceService } from "@/middleware/services/procurement/po_processing_invoice";
import { PurchaseListService } from "@/middleware/services/procurement/PurchaseListService";
import { MRService } from "@/middleware/services/procurement/MRService";
import { Combobox } from "./ui/combobox";
import Link from "next/link";
import {
  Loader2,
  Search,
  X,
  LockOpen,
  Check,
  Info,
  ShieldCheck,
  Plus,
  Boxes,
  Layers,
  Mail,
  Clock,
  CheckCircle2,
  Edit,
  AlertTriangle,
  ExternalLink,
  Package,
  Truck,
} from "lucide-react";
import useStore from "@/stores/authStore";
import {
  Tooltip,
  TooltipTrigger,
  TooltipContent,
  TooltipProvider,
} from "@/components/ui/tooltip";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { InvoiceDialog } from "./ui/InvoiceUpload";
import { formatDateGlobal } from "./ui/GlobalDateFormat";
import GrnUploadComponent from "./grn-upload-invoice";
import PurchaseBookingComponent from "./purchase-booking-componant";
import { Badge } from "@/components/ui/badge";
import { set } from "date-fns";
import { Checkbox } from "@radix-ui/react-checkbox";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@radix-ui/react-accordion";
import QCBatchManager from "./Qc_Batch_Manager";

// --- Custom Components for better UX (Unchanged) ---

// 1. Vendor Selection Popover Component (Unchanged)
const VendorSelect = ({ vendors, selectedVendor, setSelectedVendor, isLocked }) => {
  const [vendorSearch, setVendorSearch] = useState("");
  const [isOpen, setIsOpen] = useState(false);

  const searchedVendors = useMemo(
    () =>
      vendors.filter(
        (v) => v.name?.toLowerCase().includes(vendorSearch.toLowerCase()),
      ),
    [vendors, vendorSearch],
  );

  const handleSelect = (vendorName) => {
    if (isLocked) return;
    setSelectedVendor(vendorName);
    setVendorSearch("");
    setIsOpen(false);
  };

  return (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          disabled={isLocked}
          className="w-full justify-start dark:bg-gray-800 dark:border-gray-700"
        >
          {selectedVendor || "Select Vendor"}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        className="w-[calc(100vw-32px)] sm:w-[32rem] p-0"
        align="start"
      >
        <Input
          placeholder="Search vendor..."
          value={vendorSearch}
          onChange={(e) => setVendorSearch(e.target.value)}
          className="dark:bg-gray-800 dark:border-gray-700"
        />
        <ScrollArea className="h-56">
          <div className="border-t dark:border-gray-700">
            {searchedVendors.length === 0 ? (
              <p className="p-3 text-sm text-center">No vendors found</p>
            ) : (
              searchedVendors.map((vendor) => (
                <div
                  key={vendor.id}
                  className={`p-3 cursor-pointer text-sm transition-colors ${
                    isLocked
                      ? "opacity-50 cursor-not-allowed"
                      : "hover:bg-gray-100 dark:hover:bg-gray-800"
                  }`}
                  onClick={() => handleSelect(vendor.name)}
                >
                  {vendor.name}
                </div>
              ))
            )}
          </div>
        </ScrollArea>
      </PopoverContent>
    </Popover>
  );
};

// 2. PO Selection Popover Component — shows unique PO numbers, grouped from item-level rows
const POSelect = ({ poList, selectedVendor, onSelectPO, poLoading, isLocked }) => {
  const [poSearch, setPoSearch] = useState("");
  const [isOpen, setIsOpen] = useState(false);

  // Deduplicate: group item-level rows into unique PO entries
  const uniquePOs = useMemo(() => {
    const normalize = (str?: string) =>
      (str || "").toLowerCase().replace(/[^a-z0-9]/gi, "");
    const vendorRows = poList.filter(
      (p) => normalize(p.party_name) === normalize(selectedVendor),
    );
    // Group by order_number
    const grouped: Record<
      string,
      {
        order_number: string;
        party_name: string;
        item_count: number;
        due_on: string | null;
        overdue: boolean;
      }
    > = {};
    for (const row of vendorRows) {
      if (!grouped[row.order_number]) {
        grouped[row.order_number] = {
          order_number: row.order_number,
          party_name: row.party_name,
          item_count: 0,
          due_on: row.due_on,
          overdue: row.overdue,
        };
      }
      grouped[row.order_number].item_count += 1;
      // Use the earliest due_on
      if (
        row.due_on &&
        (!grouped[row.order_number].due_on ||
          row.due_on < grouped[row.order_number].due_on!)
      ) {
        grouped[row.order_number].due_on = row.due_on;
      }
      if (row.overdue) grouped[row.order_number].overdue = true;
    }
    const list = Object.values(grouped);
    const s = poSearch.toLowerCase();
    return s ? list.filter((p) => p.order_number.toLowerCase().includes(s)) : list;
  }, [poList, selectedVendor, poSearch]);

  const handleSelect = (orderNumber) => {
    if (isLocked) return;
    onSelectPO(orderNumber);
    setPoSearch("");
    setIsOpen(false);
  };

  return (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          disabled={isLocked || poLoading}
          className="w-full justify-start dark:bg-gray-800 dark:border-gray-700"
        >
          {poLoading ? "Loading POs..." : "Select Purchase Order"}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        className="w-[calc(100vw-32px)] sm:w-[32rem] p-0"
        align="start"
      >
        <Input
          placeholder="Search PO number..."
          value={poSearch}
          onChange={(e) => setPoSearch(e.target.value)}
          className="dark:bg-gray-800 dark:border-gray-700"
        />
        <ScrollArea className="h-60">
          <div className="border-t dark:border-gray-700">
            {poLoading ? (
              <p className="p-3 text-sm text-center">Loading POs...</p>
            ) : uniquePOs.length === 0 ? (
              <p className="p-3 text-sm text-center">No PO found for this vendor</p>
            ) : (
              uniquePOs.map((po) => (
                <div
                  key={po.order_number}
                  className={`p-3 cursor-pointer text-sm transition-colors ${
                    isLocked
                      ? "opacity-50 cursor-not-allowed"
                      : "hover:bg-gray-100 dark:hover:bg-gray-800"
                  }`}
                  onClick={() => handleSelect(po.order_number)}
                >
                  <div className="flex items-center justify-between">
                    <p className="font-semibold">{po.order_number}</p>
                    {po.overdue && (
                      <span className="text-[10px] bg-red-100 text-red-600 border border-red-200 px-1.5 py-0.5 rounded-full font-bold">
                        Overdue
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-gray-500 dark:text-gray-400">
                    {po.item_count} item{po.item_count !== 1 ? "s" : ""}
                    {po.due_on ? ` · Due ${po.due_on}` : ""}
                  </p>
                </div>
              ))
            )}
          </div>
        </ScrollArea>
      </PopoverContent>
    </Popover>
  );
};

// 2b. Purchase List Selection Popover Component (NEW)
const PurchaseListSelect = ({
  purchaseLists,
  selectedVendorId,
  onSelect,
  loading,
  isLocked,
}: any) => {
  const [search, setSearch] = useState("");
  const [isOpen, setIsOpen] = useState(false);

  const filtered = useMemo(() => {
    return purchaseLists.filter((p: any) => {
      // 1. Filter by vendor if one is selected
      if (selectedVendorId) {
        const hasVendor = p.vendor_ids?.some(
          (v: any) => v.vendor_id === selectedVendorId && v.is_provisional,
        );
        if (!hasVendor) return false;
      }

      // 2. Filter by search string
      const s = search.toLowerCase();
      return (
        p.id.toString().includes(s) ||
        p.title?.toLowerCase().includes(s) ||
        p.type_name?.toLowerCase().includes(s) ||
        p.department_name?.toLowerCase().includes(s)
      );
    });
  }, [purchaseLists, search, selectedVendorId]);

  return (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          disabled={isLocked || loading}
          className="w-full justify-start dark:bg-gray-800 dark:border-gray-700"
        >
          {loading ? "Loading Lists..." : "Select Purchase List"}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        className="w-[calc(100vw-32px)] sm:w-[32rem] p-0"
        align="start"
      >
        <Input
          placeholder="Search List (ID, Title, Type, Dept)..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="dark:bg-gray-800 dark:border-gray-700"
        />
        <ScrollArea className="h-60">
          <div className="border-t dark:border-gray-700">
            {loading ? (
              <p className="p-3 text-sm text-center">Loading Lists...</p>
            ) : filtered.length === 0 ? (
              <p className="p-3 text-sm text-center">
                No matching lists found {selectedVendorId ? "for this vendor" : ""}
              </p>
            ) : (
              filtered.map((list: any) => (
                <div
                  key={list.id}
                  className={`p-3 cursor-pointer text-sm transition-colors ${
                    isLocked
                      ? "opacity-50 cursor-not-allowed"
                      : "hover:bg-gray-100 dark:hover:bg-gray-800"
                  }`}
                  onClick={() => {
                    if (isLocked) return;
                    onSelect(list.id);
                    setSearch("");
                    setIsOpen(false);
                  }}
                >
                  <p className="font-semibold">
                    List #{list.id} {list.title && `- ${list.title}`}
                  </p>
                  <div className="flex gap-2 text-[10px] text-gray-500">
                    <span className="bg-blue-100 text-blue-700 px-1 rounded">
                      {list.type_name}
                    </span>
                    <span className="bg-gray-100 text-gray-700 px-1 rounded">
                      {list.department_name}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        </ScrollArea>
      </PopoverContent>
    </Popover>
  );
};

const InvoiceListSection = ({
  title,
  invoices = [],
  isLocked,
  deleteLoading,
  handleDeleteInvoice,
  showGateEntryBadge,
  gateEntryNo,
}) => (
  <div className="mt-4 space-y-3">
    <p className="font-medium text-sm border-b pb-2 dark:border-gray-700 text-gray-700 dark:text-gray-300">
      {title} ({(invoices || []).length}):
    </p>

    {(invoices || []).length === 0 ? (
      <p className="text-sm text-gray-500 dark:text-gray-400">
        No {title.toLowerCase()} found.
      </p>
    ) : (
      (invoices || []).map((inv) => (
        <div
          key={inv.invoice_id}
          // The main container remains the same, ensuring two sections: details (flex-1) and button (flex-shrink-0)
          className="flex flex-col sm:flex-row justify-between items-start sm:items-center border dark:border-gray-700 p-3 rounded-md bg-gray-50 dark:bg-gray-800"
        >
          {/* File Details Section - This is the primary flexible area */}
          <div className="flex-1 min-w-0 pr-2">
            {/* Invoice File Link */}
            <Button
              variant="link"
              className="p-0 text-left h-auto justify-start text-sm font-medium truncate w-full dark:text-gray-300"
              onClick={() => window.open(inv.file_url, "_blank")}
            >
              <Search className="w-4 h-4 mr-1 text-blue-500 flex-shrink-0" />
              <span className="truncate">{inv.file_name}</span>
            </Button>

            {/* Upload Date */}
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
              Uploaded: {formatDateGlobal(inv.created_at)}
            </p>

            {/* Inside the details div, next to the Upload Date */}
            <div className="flex items-center gap-2 mt-1">
              <p className="text-[10px] text-gray-500 dark:text-gray-400">
                Uploaded: {formatDateGlobal(inv.created_at)}
              </p>
              {/* Show which Gate Entry this belongs to in history list */}
              {showGateEntryBadge && (
                <span className="text-[10px] bg-gray-200 dark:bg-gray-700 px-1.5 py-0.5 rounded text-gray-600 dark:text-gray-400">
                  GE #{inv.gate_entry_id}
                </span>
              )}
            </div>

            {/* 🚨 CONSOLIDATED GRN DETAILS HERE 🚨 */}
            {inv.grn_number && inv.grn_date && (
              <div className="mt-1 text-xs font-semibold text-green-700 dark:text-green-400 bg-green-100 dark:bg-green-900/50 p-1 rounded-sm inline-block">
                GRN: {inv.grn_number} (on {formatDateGlobal(inv.grn_date)})
              </div>
            )}
            {/* ------------------------------------ */}
            {/* Purchase Booking Status Badge (NEW) */}
            {inv.purchase_booking_number && inv.purchase_booking_date && (
              <div className="text-xs font-semibold text-indigo-700 dark:text-indigo-400 bg-indigo-100 dark:bg-indigo-900/50 p-1 rounded-sm inline-block">
                PB: {inv.purchase_booking_number}{" "}
              </div>
            )}

            {/* 🚚 Extra Charges Badge & Remarks */}
            {inv.extra_charges !== undefined && inv.extra_charges !== null && Number(inv.extra_charges) > 0 ? (
              <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
                <span className="font-semibold text-purple-700 dark:text-purple-300 bg-purple-100 dark:bg-purple-900/50 px-2 py-0.5 rounded-sm">
                  Extra Charges: ₹{Number(inv.extra_charges).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </span>
                {inv.extra_charges_remarks && (
                  <span className="text-gray-600 dark:text-gray-400 italic text-[11px] truncate max-w-xs" title={inv.extra_charges_remarks}>
                    ({inv.extra_charges_remarks})
                  </span>
                )}
              </div>
            ) : null}

            {/* Add a pending status if GRN is missing but PB is not yet available (optional) */}
            {!inv.grn_number && !inv.purchase_booking_number && (
              <div className="text-xs font-medium text-yellow-700 dark:text-yellow-400 bg-yellow-100 dark:bg-yellow-900/50 p-1 rounded-sm inline-block">
                Pending Processing                  {" "}
              </div>
            )}
          </div>

          {/* Delete Button Section - This stays on the right and doesn't shrink */}
          <div className="mt-2 sm:mt-0 flex-shrink-0">
            <Button
              variant="destructive"
              size="sm"
              className="w-full sm:w-auto"
              disabled={isLocked || deleteLoading === inv.invoice_id}
              onClick={() => handleDeleteInvoice(inv.invoice_id)}
            >
              {deleteLoading === inv.invoice_id ? (
                <Loader2 className="animate-spin w-4 h-4 mr-2" />
              ) : (
                <X className="w-4 h-4 mr-1" />
              )}
              Delete
            </Button>
          </div>
        </div>
      ))
    )}
  </div>
);

const InvoiceManagementSection = ({
  newlyUploaded = [],
  previouslyUploaded = [],
  isLocked,
  deleteLoading,
  handleDeleteInvoice,
  setIsInvoiceDialogOpen,
  handleInvoiceUpload,
  isInvoiceDialogOpen,
  gateEntryNo,
  gateEntryId,
  invoiceData = [], // Default to empty array
  poNumber,
  logisticDetails,
}: any) => {
  const currentInvoices = Array.isArray(newlyUploaded) ? [...newlyUploaded] : [];

  // Filter invoices belonging to this PO but DIFFERENT gate entries
  const historyInvoices = Array.isArray(invoiceData)
    ? invoiceData.filter((inv) => inv && inv.gate_entry_id !== gateEntryId)
    : [];

  return (
    <section className="space-y-4 p-4 border rounded-lg dark:border-gray-700 bg-white dark:bg-zinc-950">
      <div className="flex justify-between items-center">
        <h3 className="font-bold text-lg">Invoice Management 🧾</h3>
        <Badge
          variant="outline"
          className="bg-purple-50 text-purple-700 border-purple-200"
        >
          PO Activity
        </Badge>
      </div>

      <Button
        className="w-full bg-purple-600 hover:bg-purple-700 text-white transition-colors"
        disabled={isLocked}
        onClick={() => setIsInvoiceDialogOpen(true)}
      >
        Upload Invoice for Current Entry
      </Button>

      {/* --- SECTION A: CURRENT GATE ENTRY --- */}
      <div className="space-y-2">
        <h4 className="text-xs uppercase tracking-wider font-bold text-purple-600 flex items-center gap-2">
          <div className="w-2 h-2 rounded-full bg-purple-600 animate-pulse" />
          Current Gate Entry Invoices
        </h4>
        {currentInvoices.length > 0 ? (
          <InvoiceListSection
            invoices={currentInvoices}
            title="Active"
            isLocked={isLocked}
            deleteLoading={deleteLoading}
            handleDeleteInvoice={handleDeleteInvoice}
            gateEntryNo={gateEntryNo}
          />
        ) : (
          <div className="p-6 border border-dashed rounded-md text-center bg-gray-50/50 dark:bg-gray-900/20">
            <p className="text-xs text-gray-500">
              No invoices attached to this specific gate entry yet.
            </p>
          </div>
        )}
      </div>

      {/* --- SECTION B: PO HISTORY (Collapsible) --- */}
      {historyInvoices.length > 0 && (
        <Accordion
          type="single"
          collapsible
          className="w-full border-t border-gray-100 dark:border-gray-800 pt-2"
        >
          <AccordionItem value="history" className="border-none">
            <AccordionTrigger className="hover:no-underline py-2 opacity-70 hover:opacity-100 transition-opacity">
              <span className="text-sm font-medium text-gray-500 flex items-center gap-2">
                <Layers className="w-4 h-4" />
                Other Invoices for this PO ({historyInvoices.length})
              </span>
            </AccordionTrigger>
            <AccordionContent>
              <div className="space-y-4 bg-gray-50 dark:bg-zinc-900/50 p-3 rounded-xl border dark:border-gray-800">
                <InvoiceListSection
                  title="Historical"
                  invoices={historyInvoices}
                  isLocked={true} // Locked because these belong to other entries
                  deleteLoading={deleteLoading}
                  handleDeleteInvoice={handleDeleteInvoice}
                  gateEntryNo={gateEntryNo}
                  showGateEntryBadge={true} // New prop to show which GE it belongs to
                />
                <div className="flex items-start gap-2 text-[10px] text-zinc-400 bg-white dark:bg-zinc-800 p-2 rounded border dark:border-gray-700">
                  <Info className="w-3 h-3 mt-0.5 flex-shrink-0" />
                  <span>
                    These invoices were uploaded in previous Gate Entries. They are
                    shown here for reference to avoid duplicate processing.
                  </span>
                </div>
              </div>
            </AccordionContent>
          </AccordionItem>
        </Accordion>
      )}

      {/* Upload Dialog */}
      <InvoiceDialog
        open={isInvoiceDialogOpen}
        setOpen={setIsInvoiceDialogOpen}
        onUpload={handleInvoiceUpload}
        gateEntryId={gateEntryId}
        gateEntryNo={gateEntryNo}
        poNumber={poNumber}
        logisticDetails={logisticDetails}
      />
    </section>
  );
};

const getApproverInfo = (entry: any) => {
  if (entry?.pending_approval) {
    return {
      name: entry.pending_approval.approver_name || "Drashty (Warehouse)",
      email: entry.pending_approval.approver_email || "sabina.shaikh@hairdramacompany.com",
      role: entry.pending_approval.approver_role || "Warehouse Receipt Inward",
      message: entry.pending_approval.message || "",
    };
  }
  if (entry?.location === "Delhi") {
    return {
      name: "Veerendra Kumar (Delhi)",
      email: "veerendra.kumar@hairdramacompany.com",
      role: "Delhi Operations Inward",
      message: "",
    };
  }
  const prefix = String(entry?.material_type || "").split(":")[0].trim();
  if (prefix === "2" || prefix === "4") {
    return {
      name: "Inventory Team (Ahmedabad)",
      email: "inv.ahmd@hairdramacompany.com",
      role: prefix === "4" ? "Job Work SFG Inward" : "Raw Material Inward",
      message: "",
    };
  }
  if (prefix === "5") {
    return {
      name: "Nagji (Packaging)",
      email: "nagji@hairdramacompany.com",
      role: "Packaging Material Inward",
      message: "",
    };
  }
  return {
    name: "Drashty (Warehouse)",
    email: "sabina.shaikh@hairdramacompany.com",
    role: "Warehouse Finished Goods Inward",
    message: "",
  };
};

export default function GateEntryBifurcation({
  entry,
  reload,
}: {
  entry: any;
  reload?: () => void;
}) {
  const [processType, setProcessType] = useState(entry?.process_type || "");
  const [allUsers, setAllUsers] = useState<any[]>([]);

  useEffect(() => {
    const fetchUsers = async () => {
      try {
        const res = await UsersService.getAllUser();
        setAllUsers(res || []);
      } catch (err) {
        console.error("Failed to fetch users", err);
      }
    };
    fetchUsers();
  }, []);

  // Vendor states
  const [vendors, setVendors] = useState<any[]>([]);
  const [selectedVendor, setSelectedVendor] = useState(entry?.vendor_name || "");

  // PO states
  const [poList, setPoList] = useState<any[]>([]);
  const [poLoading, setPoLoading] = useState(false);

  // Invoice states
  const [invoiceData, setInvoiceData] = useState<any[]>([]); // Holds ALL fetched invoices
  const [deleteLoading, setDeleteLoading] = useState(null);
  const [isInvoiceDialogOpen, setIsInvoiceDialogOpen] = useState(false);

  // Free sample
  const [freeSampleRemarks, setFreeSampleRemarks] = useState(entry?.remarks || "");

  // 🆕 Provisional Vendor & Purchase List states
  const [proVendors, setProVendors] = useState<any[]>([]);
  const [purchaseLists, setPurchaseLists] = useState<any[]>([]);
  const [proLoading, setProLoading] = useState(false);
  const [selectedProVendorId, setSelectedProVendorId] = useState(
    entry?.provisional_vendor_id || null,
  );
  const [selectedPurchaseListId, setSelectedPurchaseListId] = useState(
    entry?.purchase_list_id || null,
  );

  const initialIdentifiedItems = entry?.identified_items || [];
  const initItems = initialIdentifiedItems.filter((i: any) => !i.__snapshot__);
  const initSnapshot = initialIdentifiedItems.find((i: any) => i.__snapshot__)
    ?.__snapshot__;

  // 🆕 Receipt Verification states
  const [verifiedItems, setVerifiedItems] = useState<any[]>(initItems);
  const [poBalanceAmount, setPoBalanceAmount] = useState<number>(
    initSnapshot?.poBalanceAmount || 0,
  );
  const [totalPoAmount, setTotalPoAmount] = useState<number>(
    initSnapshot?.totalPoAmount || 0,
  );
  const [advancePaid, setAdvancePaid] = useState<number>(
    initSnapshot?.advancePaid || 0,
  );
  const [previouslyReceivedAmount, setPreviouslyReceivedAmount] = useState<number>(
    initSnapshot?.previouslyReceivedAmount || 0,
  );
  const [isFetchingReceipt, setIsFetchingReceipt] = useState(false);
  const [otherChargeReason, setOtherChargeReason] = useState("");
  const [otherChargeAmount, setOtherChargeAmount] = useState("");

  // 🆕 Delivery Milestone states (Connecting mr_delivery_timeline to gate entry)
  const [deliveryOptions, setDeliveryOptions] = useState<any[]>([]);
  const [selectedDeliveryLabel, setSelectedDeliveryLabel] = useState<string>(
    initSnapshot?.delivery_label || "",
  );
  const [isFetchingDeliveries, setIsFetchingDeliveries] = useState(false);
  const [reloadDefaultTrigger, setReloadDefaultTrigger] = useState(0);

  // 🆕 Imprest fields
  const [isImprestPaid, setIsImprestPaid] = useState<boolean>(
    entry?.is_imprest_paid || false,
  );
  const [imprestPerson, setImprestPerson] = useState(entry?.imprest_person || "");
  const [imprestAmount, setImprestAmount] = useState(entry?.imprest_amount || "");
  const [imprestRemarks, setImprestRemarks] = useState(
    entry?.imprest_remarks || "",
  );
  const [imprestDate, setImprestDate] = useState(entry?.imprest_date || "");

  const handleAddOtherCharge = () => {
    if (!otherChargeReason || !otherChargeAmount) return;
    const newCharge = {
      product_name: `Charge: ${otherChargeReason}`,
      sku: "MISC-CHARGE",
      qty: 1,
      uom: "unit",
      total_amount: parseFloat(otherChargeAmount),
      is_other_charge: true,
    };
    setVerifiedItems([...verifiedItems, newCharge]);
    setOtherChargeReason("");
    setOtherChargeAmount("");
  };

  const [isQcRequired, setIsQcRequired] = useState(entry?.is_qc_required ?? true);
  const [materialType, setMaterialType] = useState(
    entry?.material_type || "3: Job Work FG"
  );

  const totalJobWorkQty = useMemo(() => {
    return (verifiedItems || [])
      .filter((i: any) => !i.is_other_charge && !i.__snapshot__)
      .reduce((sum: number, it: any) => sum + (Number(it.received_qty ?? it.qty ?? 0) || 0), 0);
  }, [verifiedItems]);

  // Submit loading
  const [submitLoading, setSubmitLoading] = useState(false);
  const [isLocked, setIsLocked] = useState(Boolean(entry?.process_type));
  const isJobWorkOut = processType === "job_work" && entry?.is_inward === false;
  const hasJobWorkPlan = Boolean(entry?.has_job_work_plan || entry?.job_work_plan_id);

  const currentStatus = entry?.status;

  // 🛡️ Determine if this gate entry is already verified or in downstream stages (QC, GRN, PB, Completed)
  const isAlreadyVerified =
    [
      "processed",
      "pending_grn",
      "pending_pb",
      "completed",
      "grn_done",
      "invoice_pending",
      "qc_receipient_pending",
      "pending_receipt_approval",
      "qc_review_pending",
      "qc_rejected",
    ].includes(currentStatus) ||
    Boolean(entry?.is_physical_invoice_checked) ||
    isJobWorkOut;

  // 🛡️ Gate entry already has saved identified items from before delivery milestone logic was added
  const hasSavedItemsFromEntry = Boolean(
    entry?.identified_items &&
    entry.identified_items.filter((i: any) => !i.__snapshot__).length > 0
  );

  const [isPhysicalVerified, setIsPhysicalVerified] = useState(
    entry?.is_physical_invoice_checked || false,
  );

  const [isGrnRequired, setIsGrnRequired] = useState(true);

  // 🔴 Duplicate bill info — set when backend returns 409
  const [duplicateBillInfo, setDuplicateBillInfo] = useState<null | {
    message: string;
    duplicate_gate_entry: {
      id: number;
      gate_entry_no: string;
      bill_no: string;
      vendor_name: string;
      status: string;
      po_number: string;
    };
  }>(null);

  // 👤 User authorization for editing Bill No (Abhishek Chawda 294, Veerendra Kumar 16, Bhavin Solanki 270, Dev 7)
  const currentUser = useStore((state) => state.user);
  const canEditBillNo =
    currentUser?.id === 270 ||
    currentUser?.id === 294 ||
    currentUser?.id === 16 ||
    currentUser?.role === 7;

  // 👤 User authorization for Default Flow in Gate Entry (Abhishek Chavda abhishek.chavda@hairdramacompany.com, ID 294, Role 7)
  const isDefaultFlowAllowed = useMemo(() => {
    const email = (currentUser?.email || "").trim().toLowerCase();
    const role = Number(currentUser?.role);
    const userId = Number(currentUser?.id);
    return (
      email === "abhishek.chavda@hairdramacompany.com" ||
      role === 7 ||
      userId === 294
    );
  }, [currentUser]);

  const [rawPoSkus, setRawPoSkus] = useState<any[]>([]);

  const selectedDeliveryObj = useMemo(() => {
    if (!selectedDeliveryLabel || selectedDeliveryLabel === "DEFAULT_ALL") return null;
    return deliveryOptions.find((d: any) => d.delivery_label === selectedDeliveryLabel) || null;
  }, [selectedDeliveryLabel, deliveryOptions]);

  const isSelectedDeliveryMissingDispatch = useMemo(() => {
    // 🛡️ Historical / Already Verified Gate Entries:
    // If the parcel identification is ALREADY done/verified/locked or items were already saved,
    // never block or hide items with missing dispatch date!
    if (isAlreadyVerified || isLocked || hasSavedItemsFromEntry) {
      return false;
    }
    if (!selectedDeliveryObj) return false;
    const hasActualDispatch = Boolean(
      (selectedDeliveryObj.actual_dispatch_date && selectedDeliveryObj.actual_dispatch_date.trim()) ||
      (selectedDeliveryObj.is_dispatched && selectedDeliveryObj.actual_dispatch_date)
    );
    return !hasActualDispatch;
  }, [selectedDeliveryObj, isAlreadyVerified, isLocked, hasSavedItemsFromEntry]);

  // ✏️ Mini Edit Bill No State
  const [currentBillNo, setCurrentBillNo] = useState(entry?.bill_no || "");
  const [isEditingBillNo, setIsEditingBillNo] = useState(false);
  const [editBillNoValue, setEditBillNoValue] = useState("");
  const [savingBillNo, setSavingBillNo] = useState(false);
  const [editBillDuplicateInfo, setEditBillDuplicateInfo] = useState<any>(null);
  const [checkingEditBillDup, setCheckingEditBillDup] = useState(false);

  useEffect(() => {
    setCurrentBillNo(entry?.bill_no || "");
  }, [entry?.bill_no]);

  const approverDisplay = useMemo(() => getApproverInfo(entry), [entry]);
  const isWaitingApproval =
    entry?.status === "pending_receipt_approval" ||
    entry?.status === "qc_receipient_pending" ||
    Boolean(entry?.pending_approval?.is_waiting);
  const isAlreadyApproved = Boolean(
    entry?.is_received_by_owner || entry?.pending_approval?.is_approved
  );

  const [form, setForm] = useState({
    document_remarks: entry?.document_remarks || "",
    po_number: entry?.po_number || "",
    remarks: entry?.remarks || "",
    gateEntryId: entry?.id || null,
    gateEntryNo: entry?.gate_entry_no || null,
    grn_number: entry?.grn_number || "",
    purchase_booking_number: entry?.purchase_booking_number || "",
    owner: String(entry?.owner || ""),
  });

  // 🆕 QC Inspection Batches for Summary & Purchase Booking view
  const [qcBatchesForSummary, setQcBatchesForSummary] = useState<any[]>([]);
  const [isLoadingQcSummary, setIsLoadingQcSummary] = useState(false);

  const fetchQcSummaryBatches = useCallback(async () => {
    if (!entry?.id) return;
    try {
      setIsLoadingQcSummary(true);
      const res = await GateEntryPointService.listEntryBatches(entry.id);
      setQcBatchesForSummary(res?.data || res || []);
    } catch (err) {
      console.error("Failed to fetch QC batches for summary", err);
    } finally {
      setIsLoadingQcSummary(false);
    }
  }, [entry?.id]);

  useEffect(() => {
    if (entry?.id) {
      fetchQcSummaryBatches();
    }
  }, [entry?.id, entry?.is_qc_required, entry?.qc_completed, fetchQcSummaryBatches]);

  const updateField = (key, value) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  // FETCH VENDORS (Unchanged)
  const fetchVendors = useCallback(async () => {
    try {
      const res = await UsersService.getAllVendors();
      setVendors(res || []);
    } catch (err) {
      console.error("Vendor fetch error:", err);
    }
  }, []);

  // FETCH PROVISIONAL VENDORS & LISTS (NEW)
  const fetchProData = useCallback(async () => {
    try {
      setProLoading(true);
      const [vRes, lRes] = await Promise.all([
        PurchaseListService.getVendors(),
        PurchaseListService.getAllLists(),
      ]);
      setProVendors(vRes.filter((v: any) => v.is_provisional) || []);
      // Handle potential case differences in status (Marshmallow might dump NAME instead of VALUE)
      setPurchaseLists(
        lRes.filter((l: any) => {
          const s = l.status?.toString().toUpperCase();
          return s === "APPROVED" || s === "SHOPPING";
        }) || [],
      );
    } catch (err) {
      console.error("Pro data fetch error:", err);
    } finally {
      setProLoading(false);
    }
  }, []);

  // FETCH POs (Unchanged)
  const fetchPOs = useCallback(async () => {
    try {
      setPoLoading(true);
      const res = await GateEntryPointService.openPoList();
      console.log("Raw PO response:", res);
      setPoList(res?.open_purchase_orders || []);
      console.log("Fetched POs:", res);
    } catch (err) {
      console.error("PO fetch error:", err);
    } finally {
      setPoLoading(false);
    }
  }, []);

  // FETCH INVOICES (Unchanged)
  const fetchInvoice = useCallback(async (orderNumber) => {
    if (!orderNumber) return setInvoiceData([]);
    try {
      const list =
        await ProcurementPoProcessingInvoiceService.getPoInvoice(orderNumber);
      setInvoiceData(list || []);
      console.log("Fetched Invoices:", list);
    } catch {
      setInvoiceData([]);
    }
  }, []);

  // UPLOAD INVOICE
  const handleInvoiceUpload = async (
    file,
    isChallan,
    gateEntryId,
    extraCharges?: number | null,
    extraChargesRemarks?: string | null
  ) => {
    if (!file || !form.po_number) {
      toast.error("Please select PO first and upload a file.");
      return;
    }

    try {
      await ProcurementPoProcessingInvoiceService.uploadPoProcessingInvoice(
        form.po_number,
        file,
        isChallan,
        gateEntryId,
        extraCharges,
        extraChargesRemarks,
      );

      toast.success("Invoice uploaded!");
      await fetchInvoice(form.po_number);
      setIsInvoiceDialogOpen(false);
    } catch (err) {
      toast.error("Failed to upload invoice.");
    }
  };

  // DELETE INVOICE (Unchanged)
  const handleDeleteInvoice = async (invoiceId) => {
    if (isLocked) return;
    setDeleteLoading(invoiceId);
    try {
      await ProcurementPoProcessingInvoiceService.deletePoInvoice(invoiceId);
      toast.success("Invoice deleted");
      fetchInvoice(form.po_number);
    } catch {
      toast.error("Delete failed");
    } finally {
      setDeleteLoading(null);
    }
  };

  // INITIAL LOAD & PROCESS TYPE CHANGE
  useEffect(() => {
    fetchVendors();
    if (
      processType &&
      (processType === "purchase_goods" ||
        processType === "job_work" ||
        processType === "Service & Expense")
    ) {
      fetchPOs();
    }
  }, [processType, fetchVendors, fetchPOs]);

  // LOAD PRO DATA ON TYPE CHANGE (NEW)
  useEffect(() => {
    if (processType === "cash_purchase_unregistered") {
      fetchProData();
    }
  }, [processType, fetchProData]);

  // 🆕 Load Reviewed items for verification form (cash_purchase)
  useEffect(() => {
    const fetchReviewed = async () => {
      // If we already have items saved for this list in the entry, don't re-fetch!
      if (
        entry?.identified_items?.length > 0 &&
        selectedPurchaseListId === entry?.purchase_list_id
      ) {
        setVerifiedItems(entry.identified_items);
        return;
      }

      if (
        processType === "cash_purchase_unregistered" &&
        selectedProVendorId &&
        selectedPurchaseListId &&
        !isLocked // Only auto-fetch if not already identified
      ) {
        try {
          setIsFetchingReceipt(true);
          const items = await PurchaseListService.getReviewedItems(
            selectedPurchaseListId,
            selectedProVendorId,
          );
          setVerifiedItems(items || []);
        } catch (err) {
          console.error("Error fetching reviewed items:", err);
        } finally {
          setIsFetchingReceipt(false);
        }
      }
    };
    fetchReviewed();
  }, [processType, selectedProVendorId, selectedPurchaseListId, isLocked, entry]);

  // 🆕 Load inward SKUs for purchase_goods / job_work when PO is selected
  useEffect(() => {
    const fetchInwardSkus = async () => {
      const isCorrectType =
        (processType === "purchase_goods" || processType === "job_work") &&
        entry?.is_inward !== false;
      const hasSavedItems =
        entry?.identified_items?.length > 0 && form.po_number === entry?.po_number;

      // Always restore from entry if available
      if (hasSavedItems) {
        setVerifiedItems(
          entry.identified_items.filter((i: any) => !i.__snapshot__),
        );
      }

      // Fetch from backend to get PO balance (and fresh items if not saved)
      if (isCorrectType && form.po_number) {
        try {
          setIsFetchingReceipt(true);
          const res = await GateEntryPointService.getInwardSkusForPo(
            form.po_number,
          );
          const skus = res?.items || res || [];
          setRawPoSkus(skus);

          const snapshot = entry?.identified_items?.find((i: any) => i.__snapshot__)
            ?.__snapshot__;
          const useSnapshot = hasSavedItems && snapshot;

          const balanceAmt = useSnapshot
            ? snapshot.poBalanceAmount
            : res?.po_balance_amount || 0;
          const totalAmt = useSnapshot
            ? snapshot.totalPoAmount
            : res?.total_po_amount || 0;
          const advPaid = useSnapshot
            ? snapshot.advancePaid
            : res?.advance_paid || 0;
          const prevRec = useSnapshot
            ? snapshot.previouslyReceivedAmount
            : res?.previously_received_amount || 0;

          setPoBalanceAmount(balanceAmt);
          setTotalPoAmount(totalAmt);
          setAdvancePaid(advPaid);
          setPreviouslyReceivedAmount(prevRec);

          if (!hasSavedItems && !isLocked) {
            // If milestone already selected, load its items
            if (selectedDeliveryLabel && selectedDeliveryLabel !== "DEFAULT_ALL") {
              loadDeliveryItems(selectedDeliveryLabel, undefined, skus);
            } else if (selectedDeliveryLabel === "DEFAULT_ALL" && isDefaultFlowAllowed) {
              // Only load all open PO SKUs if DEFAULT_ALL was explicitly chosen
              const mapped = skus.map((s: any) => ({
                skuid: s.skuid,
                sku: s.sku,
                product_name: s.product_name,
                image_url: s.image_url,
                qty: Math.max(0, s.received_qty ?? s.expected_qty ?? 0),
                received_qty: Math.max(0, s.received_qty ?? s.expected_qty ?? 0),
                expected_qty: s.expected_qty ?? 0,
                balance_qty: s.balance_qty,
                uom: s.uom || "unit", // Fallback to unit
                rate: s.rate,
                total_amount:
                  Math.max(0, s.received_qty ?? s.expected_qty ?? 0) * (s.rate ?? 0),
                is_job_work: s.is_job_work,
                parent_sku: s.parent_sku,
                is_other_charge: s.is_other_charge,
              }));
              setVerifiedItems(mapped);
            }
          } else if (hasSavedItems) {
            // Enrich existing saved items with UOM from the fresh API fetch
            // because old gate entries didn't save the UOM in their JSON.
            const enriched = entry.identified_items
              .filter((savedItem: any) => !savedItem.__snapshot__)
              .map((savedItem: any) => {
                const fresh = skus.find(
                  (skuItem: any) =>
                    skuItem.sku === savedItem.sku ||
                    skuItem.skuid === savedItem.skuid,
                );
                return {
                  ...savedItem,
                  uom: fresh?.uom || savedItem.uom || "unit", // Fallback to unit
                };
              });
            setVerifiedItems(enriched);
          }
        } catch (err) {
          console.error("Error fetching inward SKUs:", err);
          if (!hasSavedItems) setVerifiedItems([]);
        } finally {
          setIsFetchingReceipt(false);
        }
      } else if (
        processType !== "purchase_goods" &&
        processType !== "job_work" &&
        processType !== "cash_purchase_unregistered"
      ) {
        // Clear when switching away
        setVerifiedItems([]);
        setPoBalanceAmount(0);
        setTotalPoAmount(0);
        setAdvancePaid(0);
        setPreviouslyReceivedAmount(0);
      }
    };
    fetchInwardSkus();
  }, [processType, form.po_number, isLocked, entry, reloadDefaultTrigger]);

  // Helper to load items from a specific delivery milestone
  const loadDeliveryItems = useCallback(
    (delLabel: string, optionsList?: any[], fallbackSkus?: any[]) => {
      const list = optionsList || deliveryOptions;
      const selDel = list.find((d: any) => d.delivery_label === delLabel);
      if (!selDel) return;

      const hasActualDispatch = Boolean(
        (selDel.actual_dispatch_date && String(selDel.actual_dispatch_date).trim()) ||
        (selDel.is_dispatched && selDel.actual_dispatch_date)
      );

      // ⚠️ Compulsory: If actual dispatch date is not added, do not show SKUs
      if (!hasActualDispatch) {
        // 🛡️ NEVER wipe out already-saved verified items for historical or verified gate entries!
        if (hasSavedItemsFromEntry || isLocked || isAlreadyVerified) {
          return;
        }
        setVerifiedItems([]);
        setTotalPoAmount(0);
        setPoBalanceAmount(0);
        return;
      }

      const pool = fallbackSkus || rawPoSkus;
      const mapped = selDel.items.map((it: any) => {
        // Fallback rate & UOM from raw PO skus if it.rate is 0 or missing
        const matchedPool = (pool || []).find(
          (p: any) =>
            p.skuid === it.skuid ||
            (p.sku && it.sku && String(p.sku).trim().toLowerCase() === String(it.sku).trim().toLowerCase())
        );
        const finalRate = Number(it.rate) > 0 ? Number(it.rate) : Number(matchedPool?.rate || 0);
        const finalUom = it.uom || matchedPool?.uom || "PCS";
        const plannedQty = Number(it.planned_qty) || 0;

        return {
          skuid: it.skuid,
          sku: it.sku,
          product_name: it.product_name,
          image_url: it.image_url,
          qty: plannedQty,
          received_qty: plannedQty, // prefill with planned quantity as requested!
          expected_qty: plannedQty,
          balance_qty: plannedQty,
          uom: finalUom,
          rate: finalRate,
          total_amount: plannedQty * finalRate,
          is_job_work: it.is_job_work,
          parent_sku: it.parent_sku,
          timeline_id: it.timeline_id,
          delivery_label: selDel.delivery_label,
        };
      });

      setVerifiedItems(mapped);

      const delTotalAmt = mapped.reduce(
        (sum: number, i: any) => sum + (Number(i.received_qty || 0) * (Number(i.rate) || 0)),
        0,
      );
      setTotalPoAmount(delTotalAmt);
      setPoBalanceAmount(delTotalAmt);
    },
    [deliveryOptions, rawPoSkus],
  );

  // Fetch delivery milestones whenever PO is selected
  const fetchDeliveries = useCallback(
    async (isRefresh = false) => {
      if (!form.po_number || (processType !== "purchase_goods" && processType !== "job_work")) {
        setDeliveryOptions([]);
        setSelectedDeliveryLabel("");
        return;
      }
      try {
        setIsFetchingDeliveries(true);
        const res: any = await GateEntryPointService.getPoDeliveriesForInward(form.po_number);
        if (res && res.has_deliveries && res.deliveries && res.deliveries.length > 0) {
          setDeliveryOptions(res.deliveries);
          const savedLabel = entry?.identified_items?.find((i: any) => i.__snapshot__)?.__snapshot__?.delivery_label;
          const hasSavedItems = entry?.identified_items?.length > 0 && form.po_number === entry?.po_number;

          if (savedLabel) {
            setSelectedDeliveryLabel(savedLabel);
            if (!hasSavedItems || isRefresh) {
              loadDeliveryItems(savedLabel, res.deliveries);
            }
          } else if (hasSavedItems || isLocked || isAlreadyVerified || hasSavedItemsFromEntry) {
            // 🛡️ Historical / already-verified gate entry:
            // Items are already verified and loaded from entry.identified_items!
            // Do NOT overwrite or clear them with delivery items.
            if (isDefaultFlowAllowed) {
              setSelectedDeliveryLabel("DEFAULT_ALL");
            } else {
              setSelectedDeliveryLabel(res.deliveries[0]?.delivery_label || "");
            }
          } else {
            // For ALL users (including Admin & Dev):
            // Whenever delivery milestones exist on the PO, default to the delivery milestone!
            // Priority: select the first dispatched milestone, otherwise pick the first delivery milestone
            const disp = res.deliveries.find((d: any) => d.actual_dispatch_date || d.is_dispatched);
            const targetLabel = (selectedDeliveryLabel && selectedDeliveryLabel !== "DEFAULT_ALL")
              ? selectedDeliveryLabel
              : (disp ? disp.delivery_label : res.deliveries[0].delivery_label);

            const finalLabel = (selectedDeliveryLabel === "DEFAULT_ALL" && isDefaultFlowAllowed && !isRefresh)
              ? "DEFAULT_ALL"
              : targetLabel;

            setSelectedDeliveryLabel(finalLabel);
            if (finalLabel !== "DEFAULT_ALL") {
              loadDeliveryItems(finalLabel, res.deliveries);
            }
          }
          if (isRefresh) {
            toast.success("Delivery milestones refreshed.");
          }
        } else {
          setDeliveryOptions([]);
          setSelectedDeliveryLabel("");
          // If no deliveries configured for this PO, fallback to default PO skus
          const hasSaved = entry?.identified_items?.length > 0 && form.po_number === entry?.po_number;
          if (!hasSaved && !isLocked && rawPoSkus.length > 0) {
            const mapped = rawPoSkus.map((s: any) => ({
              skuid: s.skuid,
              sku: s.sku,
              product_name: s.product_name,
              image_url: s.image_url,
              qty: Math.max(0, s.received_qty ?? s.expected_qty ?? 0),
              received_qty: Math.max(0, s.received_qty ?? s.expected_qty ?? 0),
              expected_qty: s.expected_qty ?? 0,
              balance_qty: s.balance_qty,
              uom: s.uom || "unit",
              rate: s.rate,
              total_amount: Math.max(0, s.received_qty ?? s.expected_qty ?? 0) * (s.rate ?? 0),
              is_job_work: s.is_job_work,
              parent_sku: s.parent_sku,
              is_other_charge: s.is_other_charge,
            }));
            setVerifiedItems(mapped);
          }
        }
      } catch (err) {
        console.error("Failed to fetch deliveries for PO:", err);
        setDeliveryOptions([]);
      } finally {
        setIsFetchingDeliveries(false);
      }
    },
    [form.po_number, processType, entry, isDefaultFlowAllowed, selectedDeliveryLabel, rawPoSkus, isLocked, loadDeliveryItems],
  );

  useEffect(() => {
    fetchDeliveries();
  }, [form.po_number, processType, entry]);

  const handleSelectDeliveryPart = (delLabel: string) => {
    if (!delLabel || delLabel === "DEFAULT_ALL") {
      if (!isDefaultFlowAllowed) {
        toast.error("Default Flow is restricted to Admin (Abhishek Chavda / Role 7). Please select a delivery milestone.");
        return;
      }
      setSelectedDeliveryLabel("DEFAULT_ALL");
      if (rawPoSkus && rawPoSkus.length > 0) {
        const mapped = rawPoSkus.map((s: any) => ({
          skuid: s.skuid,
          sku: s.sku,
          product_name: s.product_name,
          image_url: s.image_url,
          qty: Math.max(0, s.received_qty ?? s.expected_qty ?? 0),
          received_qty: Math.max(0, s.received_qty ?? s.expected_qty ?? 0),
          expected_qty: s.expected_qty ?? 0,
          balance_qty: s.balance_qty,
          uom: s.uom || "unit",
          rate: s.rate,
          total_amount: Math.max(0, s.received_qty ?? s.expected_qty ?? 0) * (s.rate ?? 0),
          is_job_work: s.is_job_work,
          parent_sku: s.parent_sku,
          is_other_charge: s.is_other_charge,
        }));
        setVerifiedItems(mapped);
      }
      setReloadDefaultTrigger((prev) => prev + 1);
    } else {
      setSelectedDeliveryLabel(delLabel);
      loadDeliveryItems(delLabel);
    }
  };

  // LOAD POS ON TYPE CHANGE (Unchanged)
  useEffect(() => {
    if (
      processType === "purchase_goods" ||
      processType === "job_work" ||
      processType === "Service & Expense"
    ) {
      fetchPOs();
    } else if (processType !== "cash_purchase_unregistered") {
      setPoList([]);
      setSelectedVendor("");
      updateField("po_number", "");
      setInvoiceData([]);
    }
  }, [processType, fetchPOs]);

  const [poLogisticDetails, setPoLogisticDetails] = useState<any>(null);

  const fetchPoLogisticDetails = useCallback(async (orderNumber: string) => {
    if (!orderNumber) {
      setPoLogisticDetails(null);
      return;
    }
    try {
      const res = await MRService.getAllMRs(1, 10, orderNumber);
      const matchingMR = res?.data?.find((mr: any) => mr.po_number === orderNumber);
      if (matchingMR) {
        if (matchingMR.owner && !form.owner) {
          updateField("owner", String(matchingMR.owner));
        }
        if (matchingMR.logistic_cost_bearer) {
          setPoLogisticDetails({
            cost_bearer: matchingMR.logistic_cost_bearer,
            vendor_percentage: matchingMR.logistic_vendor_percentage,
            company_percentage: matchingMR.logistic_company_percentage,
            mode_of_transport: matchingMR.logistic_mode_of_transport,
          });
        } else {
          setPoLogisticDetails(null);
        }
      } else {
        setPoLogisticDetails(null);
      }
    } catch (err) {
      console.error("Failed to fetch MR logistic details:", err);
      setPoLogisticDetails(null);
    }
  }, [form.owner]);

  // LOAD INVOICES & LOGISTICS when PO changes
  useEffect(() => {
    if (form.po_number) {
      fetchInvoice(form.po_number);
      fetchPoLogisticDetails(form.po_number);
      // Try to set the selected vendor based on the PO's party_name from poList, if available
      const po = poList.find((p) => p.order_number === form.po_number);
      if (po && po.party_name) {
        setSelectedVendor(po.party_name);
      }
    } else {
      setInvoiceData([]);
      setPoLogisticDetails(null);
    }
  }, [form.po_number, fetchInvoice, fetchPoLogisticDetails, poList]);

  useEffect(() => {
    // 1. Only sync if we have invoices and a PO is selected
    if (invoiceData && invoiceData.length > 0 && form.po_number) {
      // 2. Find the specific invoice linked to THIS gate entry
      const linkedInvoice = invoiceData.find(
        (inv) => inv.gate_entry_id === entry.id,
      );

      if (linkedInvoice) {
        setForm((prev) => {
          // Check if values are actually different to avoid infinite re-renders
          const hasGrnChanged =
            linkedInvoice.grn_number &&
            prev.grn_number !== linkedInvoice.grn_number;
          const hasPbChanged =
            linkedInvoice.purchase_booking_number &&
            prev.purchase_booking_number !== linkedInvoice.purchase_booking_number;

          if (hasGrnChanged || hasPbChanged) {
            return {
              ...prev,
              grn_number: linkedInvoice.grn_number || prev.grn_number,
              purchase_booking_number:
                linkedInvoice.purchase_booking_number ||
                prev.purchase_booking_number,
            };
          }
          return prev;
        });
      }
    }
  }, [invoiceData, entry.id, form.po_number]); // Runs whenever invoices are fetched or PO changes

  // 🔍 REAL-TIME DUPLICATE BILL CHECK
  useEffect(() => {
    let isMounted = true;
    const checkDuplicate = async () => {
      const vendor = (selectedVendor || entry?.vendor_name || "").trim();
      const bill = (currentBillNo || entry?.bill_no || "").trim();
      if (!vendor || !bill) {
        if (isMounted) setDuplicateBillInfo(null);
        return;
      }

      try {
        const res = await GateEntryPointService.checkDuplicateBill(
          vendor,
          bill,
          entry?.id,
        );
        if (isMounted) {
          if (res?.is_duplicate && res.duplicate_gate_entry) {
            setDuplicateBillInfo({
              message: res.message || "Duplicate bill no detected",
              duplicate_gate_entry: res.duplicate_gate_entry,
            });
          } else {
            setDuplicateBillInfo(null);
          }
        }
      } catch (err) {
        console.error("Failed to check duplicate bill:", err);
      }
    };

    checkDuplicate();
    return () => {
      isMounted = false;
    };
  }, [selectedVendor, currentBillNo, entry?.bill_no, entry?.vendor_name, entry?.id]);

  // Real-time check while typing in mini edit Bill No
  useEffect(() => {
    if (!isEditingBillNo) {
      setEditBillDuplicateInfo(null);
      setCheckingEditBillDup(false);
      return;
    }
    let isMounted = true;
    const checkEditBillDup = async () => {
      const trimmed = (editBillNoValue || "").trim();
      const vendor = (selectedVendor || entry?.vendor_name || "").trim();
      if (!trimmed || !vendor) {
        if (isMounted) {
          setEditBillDuplicateInfo(null);
          setCheckingEditBillDup(false);
        }
        return;
      }
      setCheckingEditBillDup(true);
      try {
        const res = await GateEntryPointService.checkDuplicateBill(
          vendor,
          trimmed,
          entry?.id,
        );
        if (isMounted) {
          if (res?.is_duplicate && res.duplicate_gate_entry) {
            setEditBillDuplicateInfo(res.duplicate_gate_entry);
          } else {
            setEditBillDuplicateInfo(null);
          }
        }
      } catch (err) {
        console.error("Failed to check duplicate bill in edit mode:", err);
      } finally {
        if (isMounted) setCheckingEditBillDup(false);
      }
    };
    const timer = setTimeout(checkEditBillDup, 350);
    return () => {
      isMounted = false;
      clearTimeout(timer);
    };
  }, [editBillNoValue, isEditingBillNo, selectedVendor, entry?.vendor_name, entry?.id]);

  const handleSaveBillNo = async () => {
    const trimmed = (editBillNoValue || "").trim();
    if (!trimmed) {
      toast.error("Please enter a valid bill number.");
      return;
    }
    if (!entry?.id) {
      toast.error("Gate Entry ID not found.");
      return;
    }

    try {
      setSavingBillNo(true);
      const res = await GateEntryPointService.updateGateEntryBillNo(entry.id, {
        bill_no: trimmed,
      });

      toast.success(
        res?.message || `Bill number updated to '${trimmed}' successfully!`
      );
      setCurrentBillNo(trimmed);
      if (entry) {
        entry.bill_no = trimmed;
      }
      setIsEditingBillNo(false);

      // Re-evaluate duplicate bill status from backend response
      if (res?.is_duplicate_bill && res?.duplicate_gate_entry) {
        setDuplicateBillInfo({
          message: "Duplicate bill no detected",
          duplicate_gate_entry: res.duplicate_gate_entry,
        });
      } else {
        setDuplicateBillInfo(null);
      }
    } catch (err: any) {
      console.error("Failed to update bill number:", err);
      toast.error(
        err?.body?.message || err?.message || "Failed to update bill number."
      );
    } finally {
      setSavingBillNo(false);
    }
  };

  // SUBMIT / UPDATE PROCESS (Unchanged)
  const submitProcess = async () => {
    // ⚠️ Validation: Ensure actual dispatch date is entered for selected delivery milestone (NEW unverified entries only)
    if (!isAlreadyVerified && !isLocked && !hasSavedItemsFromEntry && selectedDeliveryObj && isSelectedDeliveryMissingDispatch) {
      toast.error(
        `Cannot submit gate entry: Actual Dispatch Date is missing for "${selectedDeliveryLabel}" in PO Tracker. Please enter the dispatch date in PO Tracker first.`
      );
      return;
    }

    if (
      deliveryOptions.length > 0 &&
      !isDefaultFlowAllowed &&
      (!selectedDeliveryLabel || selectedDeliveryLabel === "DEFAULT_ALL")
    ) {
      toast.error("Please select a delivery milestone before saving.");
      return;
    }

    // ❌ REMOVE ANY AUTO-GRN / AUTO-PB LOGIC
    // No scanning invoiceData at all.
    // GRN and PB should only come from dedicated GRN/PB upload actions.

    const isJw = processType === "job_work";
    let finalGrn = form.grn_number || targetInvoiceForPB?.grn_number || "";
    // For Job Work: When physical verification is done, bypass GRN and route to production flow
    if (isJw && isPhysicalVerified) {
      finalGrn = finalGrn || "grn-skipped production job work";
    }
    const finalPb =
      form.purchase_booking_number ||
      targetInvoiceForPB?.purchase_booking_number ||
      "";

    // For Job Work, default to "3: Job Work FG" and QC Required = true
    const resolvedMaterialType = isJw
      ? (materialType || entry?.material_type || "3: Job Work FG")
      : (entry?.material_type || undefined);

    const resolvedIsQcRequired = isJw
      ? (isQcRequired ?? true)
      : isQcRequired;

    const payload: any = {
      process_type: processType,
      vendor_name: selectedVendor,

      document_remarks: form.document_remarks,

      po_number: form.po_number,

      grn_number: finalGrn,
      purchase_booking_number: finalPb,
      is_physical_invoice_checked: isPhysicalVerified,
      send_inward_email: isJw && isPhysicalVerified,

      is_grn_required: isJw ? false : isGrnRequired,
      is_qc_required: resolvedIsQcRequired,
      material_type: resolvedMaterialType,
      total_grn_qty: isJw ? totalJobWorkQty : undefined,

      remarks:
        processType === "purchase_goods" ||
        processType === "job_work" ||
        processType === "Service & Expense" ||
        processType === "cash_purchase_unregistered"
          ? form.remarks
          : form.document_remarks,

      // 🆕 Delivery Milestone linkage
      delivery_label: selectedDeliveryLabel || undefined,

      // 🆕 New fields for cash purchase
      provisional_vendor_id: selectedProVendorId,
      purchase_list_id: selectedPurchaseListId,
      owner: form.owner ? Number(form.owner) : null,
      identified_items: [
        ...verifiedItems.filter((i: any) => !i.__snapshot__),
        {
          __snapshot__: {
            totalPoAmount,
            advancePaid,
            previouslyReceivedAmount,
            poBalanceAmount,
            delivery_label: selectedDeliveryLabel || undefined,
          },
        },
      ],

      // 🆕 Imprest fields
      is_imprest_paid: isImprestPaid,
      imprest_person: imprestPerson,
      imprest_amount: parseFloat(imprestAmount as string) || 0,
      imprest_remarks: imprestRemarks,
      imprest_date: imprestDate || undefined,
    };

    // ❗ Only if user manually typed in GRN/PB fields (if you have them)
    if (!payload.grn_number) delete payload.grn_number;
    if (!payload.purchase_booking_number) delete payload.purchase_booking_number;

    try {
      setSubmitLoading(true);
      setDuplicateBillInfo(null); // Clear any previous duplicate warning
      console.log("Submitting payload:", payload);
      await GateEntryPointService.updateGateEntry(entry.id, payload);
      console.log("Process submitted/updated successfully", payload);

      if (processType === "job_work" && isPhysicalVerified) {
        toast.success(
          isLocked
            ? "Process updated & notification sent to Preksha, Bhuvi, Utsav & inv.ahmd"
            : "Parcel identified & routed to QC (notification sent to Preksha, Bhuvi, Utsav & inv.ahmd)"
        );
      } else {
        toast.success(isLocked ? "Process updated" : "Process submitted");
      }

      setIsLocked(true);

      setTimeout(() => {
        window.location.replace("/procurement/process");
      }, 1000);
    } catch (err: any) {
      console.error(err);
      // 409 = Duplicate bill number detected for this vendor
      if (err?.status === 409 && err?.body?.is_duplicate_bill) {
        setDuplicateBillInfo({
          message: err.body.message,
          duplicate_gate_entry: err.body.duplicate_gate_entry,
        });
        toast.error("Duplicate Bill No detected! See the warning on screen.");
      } else {
        toast.error(isLocked ? "Update failed" : "Submit failed");
      }
    } finally {
      setSubmitLoading(false);
    }
  };

  const handlePoSelection = async (orderNumber) => {
    updateField("po_number", orderNumber);
    try {
      const res = await MRService.getAllMRs(1, 10, orderNumber);
      const matchingMR = res?.data?.find((mr: any) => mr.po_number === orderNumber);
      if (matchingMR?.owner) {
        updateField("owner", String(matchingMR.owner));
      }
    } catch (err) {
      console.error("Failed to fetch MR owner:", err);
    }
  };

  const handleVendorReset = () => {
    setSelectedVendor("");
    setSelectedProVendorId(null);
    updateField("po_number", "");
    setSelectedPurchaseListId(null);
    setInvoiceData([]);
  };

  const [savingOwner, setSavingOwner] = useState(false);

  const handleSaveOwner = async () => {
    if (!form.owner) {
      toast.error("Please select an owner first.");
      return;
    }
    try {
      setSavingOwner(true);
      await GateEntryPointService.updateGateEntryOwner(
        entry.id,
        Number(form.owner),
      );
      toast.success("Owner saved successfully!");
    } catch (err: any) {
      console.error(err);
      toast.error(err.body?.message || "Failed to save owner");
    } finally {
      setSavingOwner(false);
    }
  };

  const [showGrnUI, setShowGrnUI] = useState(true);
  const [showPbUI, setShowPbUI] = useState(true);

  // --- NEW LOGIC: Separate Invoices ---
  const { newlyUploaded, previouslyUploaded } = useMemo(() => {
    const currentGateInvoices = [];
    const otherPoInvoices = [];

    invoiceData.forEach((inv) => {
      // Check if the invoice's gate_entry_id matches the current gateEntryId
      // Ensure you use == or Number() if one is a string and the other is a number
      if (inv.gate_entry_id == entry.id) {
        currentGateInvoices.push(inv);
      } else {
        // These are invoices for the same PO but uploaded during different entries
        otherPoInvoices.push(inv);
      }
    });

    // Sort both by date descending (newest first)
    const sortByDate = (a, b) =>
      new Date(b.created_at).getTime() - new Date(a.created_at).getTime();

    return {
      newlyUploaded: currentGateInvoices.sort(sortByDate),
      previouslyUploaded: otherPoInvoices.sort(sortByDate),
    };
  }, [invoiceData, entry.id]); // Added gateEntryId as a dependency
  // --- END NEW LOGIC ---

  const { targetInvoiceForGrn, shouldShowGrnUpload } = useMemo(() => {
    const isInPoFlow =
      processType === "purchase_goods" ||
      (processType === "job_work" && !hasJobWorkPlan) ||
      processType === "cash_purchase_unregistered";
    const poSelected = Boolean(form.po_number);

    if (!isInPoFlow || !poSelected || invoiceData.length === 0) {
      return { targetInvoiceForGrn: null, shouldShowGrnUpload: false };
    }

    const isInitialSubmission = !entry?.process_type;
    const allInvoices = [...newlyUploaded, ...previouslyUploaded];

    // 1. Try to find an invoice already explicitly linked to this Gate Entry
    // that still needs a GRN.
    const linkedInvoiceNeedingGrn = allInvoices.find(
      (inv) => inv.gate_entry_id === entry.id && !inv.grn_number,
    );

    // 2. Fallback: Find the first available invoice that has no GRN at all
    const firstAvailableInvoice = allInvoices.find(
      (inv) => !inv.grn_number && !inv.grn_date,
    );

    // Prioritize the linked one, otherwise take the first available
    const invoiceToProcess = allInvoices.find(
      (inv) => inv.gate_entry_id === entry.id && !inv.grn_number,
    );

    const showGrnUpload =
      Boolean(invoiceToProcess) && !isLocked && !isInitialSubmission && showGrnUI;

    return {
      targetInvoiceForGrn: invoiceToProcess,
      shouldShowGrnUpload: showGrnUpload,
    };
  }, [
    processType,
    form.po_number,
    newlyUploaded,
    previouslyUploaded,
    isLocked,
    invoiceData,
    showGrnUI,
    entry.id,
  ]);

  const { targetInvoiceForPB, shouldShowPBUpload, isQcValidForBooking } = useMemo(() => {
    // ... (Keep your existing isInPoFlow and PoSelected logic) ...

    const allInvoices = [...newlyUploaded, ...previouslyUploaded];

    // Find the invoice that is ready for Booking
    const invoiceToProcess = allInvoices.find(
      (inv) =>
        inv.gate_entry_id === entry.id &&
        !inv.is_challan &&
        Boolean(inv.grn_number) &&
        !inv.purchase_booking_number,
    );

    console.log("Invoice to precoess pb and entry id", invoiceToProcess, entry.id);

    // 🚀 NEW LOGIC: Determine if we are allowed to see the PB UI
    // Scenario A: QC was required and it IS finished (qc_completed === true)
    // Scenario B: QC was NEVER required (is_qc_required === false), but must not be waiting for owner approval
    const isQcValidForBooking =
      entry?.status !== "pending_receipt_approval" &&
      entry?.status !== "qc_receipient_pending" &&
      (entry?.is_qc_required === false || entry?.qc_completed === true);

    const showPBUpload =
      Boolean(invoiceToProcess) && !isLocked && showPbUI && isQcValidForBooking; // 🚀 Only show if QC is finished or not needed

    return {
      targetInvoiceForPB: invoiceToProcess,
      shouldShowPBUpload: showPBUpload,
      isQcValidForBooking,
    };
  }, [
    processType,
    form.po_number,
    newlyUploaded,
    previouslyUploaded,
    isLocked,
    showPbUI,
    entry.id,
    entry?.status,
    entry?.is_qc_required,
    entry?.qc_completed,
  ]);

  // ✅ Corrected Parent Handler
  const handleGrnSuccess = async (grnData) => {
    // Destructure the object sent by the component
    const { grnNumber, totalGrnQty, isQcRequired, materialType } = grnData;

    try {
      // 1. Update gate entry in backend with all fields
      await GateEntryPointService.updateGateEntryExtra(entry.id, {
        grn_number: grnNumber,
        total_grn_qty: totalGrnQty,
        is_qc_required: isQcRequired,
        material_type: materialType,
      });

      // 2. Update LOCAL UI state
      setForm((prev) => ({
        ...prev,
        grn_number: grnNumber,
        total_grn_qty: totalGrnQty,
        is_qc_required: isQcRequired,
      }));

      toast.success("GRN and QC status updated successfully");

      // 3. Hide the GRN component
      setShowGrnUI(false);

      // 4. Refresh data
      fetchInvoice(form.po_number);
    } catch (err) {
      console.error(err);
      toast.error("Failed to update GRN details in Gate Entry");
    }
  };
  const handlePbSucess = async (PbNumber: any) => {
    try {
      await GateEntryPointService.updateGateEntryExtra(entry.id, {
        purchase_booking_number: PbNumber,
      });

      setForm((prev) => ({
        ...prev,
        purchase_booking_number: PbNumber,
      }));

      toast.success("PB number added to Gate Entry");

      setShowPbUI(false);

      fetchInvoice(form.po_number);
    } catch (err) {
      console.error(err);
      toast.error("Failed to update GRN in Gate Entry");
    }
  };
  // --- END NEW LOGIC ---

  const showVerificationAction =
    currentStatus === "pending_verification" && !isLocked;

  // Show the section if a PO is selected and at least one invoice exists
  const hasInvoices =
    (newlyUploaded?.length || 0) + (previouslyUploaded?.length || 0) > 0;
  const showPhysicalSection =
    (processType === "purchase_goods" ||
      processType === "job_work" ||
      processType === "cash_purchase_unregistered") &&
    form.po_number &&
    (hasInvoices || isJobWorkOut);

  const shouldShowQCManager = useMemo(() => {
    const isInPoFlow =
      processType === "purchase_goods" ||
      processType === "job_work" ||
      processType === "cash_purchase_unregistered";

    // 🚨 Mandatory: Must have passed Physical Invoice Verification!
    if (!isAlreadyVerified && !entry?.is_physical_invoice_checked) {
      return false;
    }

    const effectiveGrn = form.grn_number || entry?.grn_number || targetInvoiceForPB?.grn_number;

    // 🚨 For Job Work with Plan: routing to QC is decided by Production team in Job Work Plan dashboard
    if (processType === "job_work" && hasJobWorkPlan) {
      return (
        isInPoFlow &&
        Boolean(effectiveGrn) &&
        entry?.is_qc_required === true
      );
    }

    return (
      isInPoFlow &&
      Boolean(effectiveGrn) && // Must have a GRN
      Boolean(entry?.is_qc_required)
    );
  }, [processType, form.grn_number, entry, isAlreadyVerified, hasJobWorkPlan, targetInvoiceForPB]);

  return (
    <div className="p-4 sm:p-6 border rounded-xl bg-white dark:bg-gray-900 dark:text-gray-100 space-y-6 shadow-lg w-full max-w-4xl mx-auto">
      {" "}
      {/* HEADER */}
      <div className="bg-gray-50 dark:bg-gray-800 p-4 rounded-lg border dark:border-gray-700">
        <h2 className="text-xl font-bold text-gray-800 dark:text-gray-200">
          Gate Entry Bifurcation
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-4 text-sm">
          <p>
            <strong>Gate-Entry No:</strong> {entry?.gate_entry_no}
          </p>
          <p>
            <strong>Location:</strong>{" "}
            <span
              className={`font-semibold ${
                entry?.location === "Delhi"
                  ? "text-red-600 dark:text-red-400"
                  : "text-emerald-600 dark:text-emerald-400"
              }`}
            >
              {entry?.location || "Ahmedabad"}
            </span>
          </p>
          <p>
            <strong>Name on parcel:</strong> {entry?.parcel_name}
          </p>
          <p>
            <strong>No. Of Cartons:</strong> {entry?.no_of_packets}
          </p>
          <p>
            <strong>Total GRN QTY:</strong> {entry?.total_grn_qty}
          </p>
          <div className="space-y-1">
            <div className="flex items-center gap-1.5 flex-wrap">
              <strong>Bill No:</strong>{" "}
              <span className="font-semibold text-gray-900 dark:text-gray-100">
                {currentBillNo || entry?.bill_no || "—"}
              </span>
              {duplicateBillInfo && (
                <Badge variant="destructive" className="text-[10px] py-0 px-1.5 animate-pulse">
                  ⚠️ Duplicate Bill No!
                </Badge>
              )}
              {canEditBillNo && !isEditingBillNo && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setEditBillNoValue(currentBillNo || entry?.bill_no || "");
                    setIsEditingBillNo(true);
                  }}
                  className={`h-5 px-1.5 text-[10px] ${
                    duplicateBillInfo
                      ? "bg-red-50 text-red-700 border-red-300 hover:bg-red-100 dark:bg-red-950 dark:text-red-300 font-semibold"
                      : "bg-blue-50 text-blue-700 border-blue-200 hover:bg-blue-100 dark:bg-blue-950 dark:text-blue-300"
                  }`}
                >
                  <Edit className="w-3 h-3 mr-0.5" />
                  {duplicateBillInfo ? "Fix Duplicate Bill No" : "Edit Bill No"}
                </Button>
              )}
            </div>

            {/* ✏️ MINI EDIT BILL NO SECTION (Authorized users only) */}
            {isEditingBillNo && canEditBillNo && (
              <div className="mt-2 p-3 rounded-lg border border-red-300 dark:border-red-800 bg-red-50/70 dark:bg-red-950/30 space-y-2">
                <div className="flex items-center justify-between text-xs font-semibold text-red-900 dark:text-red-200">
                  <span className="flex items-center gap-1">
                    <Edit className="w-3.5 h-3.5 text-red-600" />
                    Edit Bill Number (Abhishek, Veerendra, Bhavin, Dev)
                  </span>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-5 w-5 text-gray-400 hover:text-gray-600"
                    onClick={() => setIsEditingBillNo(false)}
                  >
                    <X className="w-3 h-3" />
                  </Button>
                </div>

                <div className="flex items-center gap-2">
                  <Input
                    value={editBillNoValue}
                    onChange={(e) => setEditBillNoValue(e.target.value)}
                    placeholder="Enter Bill Number (e.g. INV-1001)"
                    className="h-8 text-xs bg-white dark:bg-zinc-900 border-red-300 dark:border-red-700"
                  />
                  <Button
                    size="sm"
                    onClick={handleSaveBillNo}
                    disabled={savingBillNo || !editBillNoValue.trim()}
                    className="h-8 px-3 text-xs bg-red-600 hover:bg-red-700 text-white shrink-0 font-medium"
                  >
                    {savingBillNo ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      "💾 Save Bill No"
                    )}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setIsEditingBillNo(false)}
                    disabled={savingBillNo}
                    className="h-8 px-2 text-xs shrink-0"
                  >
                    Cancel
                  </Button>
                </div>

                {checkingEditBillDup && (
                  <div className="text-[10px] text-muted-foreground flex items-center gap-1">
                    <Loader2 className="w-2.5 h-2.5 animate-spin" />
                    Checking if bill number is duplicate...
                  </div>
                )}

                {editBillDuplicateInfo && (
                  <div className="text-[11px] text-red-600 dark:text-red-400 font-medium flex items-center gap-1">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      Warning: Bill No "{editBillNoValue}" is already used in Gate Entry #{editBillDuplicateInfo.gate_entry_no} ({editBillDuplicateInfo.vendor_name || 'N/A'}, Status: {editBillDuplicateInfo.status}).
                    </span>
                  </div>
                )}
                {!editBillDuplicateInfo && editBillNoValue.trim() && editBillNoValue.trim().toLowerCase() !== (currentBillNo || "").trim().toLowerCase() && !checkingEditBillDup && (
                  <div className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>Bill No "{editBillNoValue.trim()}" is unique and available.</span>
                  </div>
                )}
              </div>
            )}
          </div>
          <p>
            <strong>PO Number:</strong>{" "}
            <span className="font-semibold text-gray-900 dark:text-gray-100">
              {form.po_number || entry?.po_number || "—"}
            </span>
          </p>
          <p>
            <strong>Process Flow:</strong>{" "}
            {entry?.is_challan_flow ? (
              <Badge
                variant="outline"
                className="bg-orange-50 text-orange-700 border-orange-200 ml-1"
              >
                Challan Flow
              </Badge>
            ) : (
              <Badge
                variant="outline"
                className="bg-blue-50 text-blue-700 border-blue-200 ml-1"
              >
                Normal (Invoice)
              </Badge>
            )}
          </p>
          {/* OWNER APPROVAL STATE WITH HOVER TOOLTIP */}
          <div className="sm:col-span-2 pt-3 border-t border-gray-200 dark:border-gray-700 mt-1 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="font-bold text-gray-700 dark:text-gray-300">Owner Receipt Approval:</span>
              <TooltipProvider delayDuration={100}>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <div className="cursor-pointer inline-flex items-center gap-1.5">
                      {isWaitingApproval ? (
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-900 border border-amber-300 dark:bg-amber-950/50 dark:text-amber-200 dark:border-amber-800 animate-pulse hover:bg-amber-200 transition-colors">
                          <Clock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                          <span>Waiting Approval: {approverDisplay.name}</span>
                          <span className="text-[10px] text-amber-700 dark:text-amber-300 underline ml-0.5">(hover info)</span>
                        </span>
                      ) : isAlreadyApproved ? (
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-900 border border-emerald-300 dark:bg-emerald-950/50 dark:text-emerald-200 dark:border-emerald-800 hover:bg-emerald-200 transition-colors">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                          <span>Approved by {approverDisplay.name}</span>
                          <span className="text-[10px] text-emerald-700 dark:text-emerald-300 underline ml-0.5">(hover info)</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium text-gray-600 bg-gray-100 border border-gray-200 dark:bg-gray-800 dark:text-gray-400 dark:border-gray-700">
                          <span>Pending Flow Completion</span>
                        </span>
                      )}
                    </div>
                  </TooltipTrigger>
                  <TooltipContent side="bottom" align="start" className="max-w-xs p-3.5 text-xs bg-slate-900 text-white rounded-xl shadow-2xl border border-slate-700 space-y-2 z-50">
                    <p className="font-bold text-sm text-amber-300 flex items-center gap-1.5 border-b border-slate-700 pb-1.5">
                      <Mail className="w-4 h-4 text-amber-400" />
                      Approval Routing Details
                    </p>
                    <div className="space-y-1">
                      <p><span className="text-slate-400">Designated Owner:</span> <strong className="text-white">{approverDisplay.name}</strong></p>
                      <p><span className="text-slate-400">Email:</span> <span className="font-mono text-amber-200">{approverDisplay.email}</span></p>
                      <p><span className="text-slate-400">Role:</span> {approverDisplay.role}</p>
                    </div>
                    {isWaitingApproval ? (
                      <div className="pt-2 border-t border-slate-700 text-amber-200 text-[11px] leading-relaxed">
                        <p className="font-bold text-amber-300 mb-0.5">⚠️ Awaiting Action:</p>
                        <p>{entry?.pending_approval?.message || `Approval mail was sent to ${approverDisplay.email}. Once ${approverDisplay.name} clicks 'Mark as Received' or 'Approve QC Batch' from the mail, this Gate Entry will unlock Step 3: Purchase Booking.`}</p>
                      </div>
                    ) : isAlreadyApproved ? (
                      <div className="pt-2 border-t border-slate-700 text-emerald-300 text-[11px] leading-relaxed">
                        <p className="font-bold text-emerald-300 mb-0.5">✅ Confirmed:</p>
                        <p>Receipt has been approved by {approverDisplay.name}. Purchase booking is unlocked.</p>
                      </div>
                    ) : (
                      <p className="text-slate-400 text-[11px] pt-1 border-t border-slate-700">
                        Once GRN or QC is completed, an automated mail will be sent to this owner for receipt confirmation.
                      </p>
                    )}
                  </TooltipContent>
                </Tooltip>
              </TooltipProvider>
            </div>
            {approverDisplay.email && (
              <span className="text-[11px] text-gray-500 font-mono flex items-center gap-1">
                <Mail className="w-3 h-3 text-gray-400" />
                {approverDisplay.email}
              </span>
            )}
          </div>
        </div>
      </div>
      <hr className="dark:border-gray-700" />
      {/* OWNER (New) */}
      <section className="space-y-2">
        <Label htmlFor="owner">Owner</Label>
        <div className="flex gap-2">
          <div className="flex-1">
            <Combobox
              options={allUsers.map((u) => ({
                label: `${u.email?.split("@")[0]}`,
                value: String(u.id),
              }))}
              value={form.owner}
              onChange={(val) => updateField("owner", val)}
              placeholder="Select Owner"
              disabled={
                Boolean(form.po_number) ||
                (entry?.status !== "pending_verification" &&
                  entry?.status !== "received")
              }
            />
          </div>
          {!form.po_number && entry?.status === "received" && (
            <Button
              variant="outline"
              onClick={handleSaveOwner}
              disabled={savingOwner}
              className="bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100 hover:text-emerald-800"
            >
              {savingOwner ? "Saving..." : "Save Owner"}
            </Button>
          )}
        </div>
      </section>
      {/* PROCESS TYPE (Unchanged) */}
      <section className="space-y-2">
        <Label htmlFor="process-type">Parcel Type</Label>
        <Select
          value={processType}
          disabled={isLocked}
          onValueChange={(value) => {
            setProcessType(value);
            // Reset dependent states when process type changes
            setSelectedVendor("");
            updateField("po_number", "");
            setInvoiceData([]);
          }}
        >
          <SelectTrigger
            id="process-type"
            className="dark:bg-gray-800 dark:border-gray-700"
          >
            <SelectValue placeholder="Select process type" />
          </SelectTrigger>
          <SelectContent className="dark:bg-gray-800 dark:text-gray-100">
            <SelectItem value="document">Document</SelectItem>
            <SelectItem value="free_sample">Free Sample</SelectItem>
            <SelectItem value="Service & Expense">Service & Expense</SelectItem>
            <SelectItem value="purchase_goods">Purchase Goods</SelectItem>
            <SelectItem value="job_work">Job Work</SelectItem>
            <SelectItem value="cash_purchase_unregistered">
              Cash Purchase (Unregistered)
            </SelectItem>
          </SelectContent>
        </Select>
      </section>
      {processType === "document" && (
        <section className="space-y-2">
          <Label htmlFor="doc-remarks">Document Remarks</Label>
          <Input
            id="doc-remarks"
            value={form.document_remarks}
            onChange={(e) => updateField("document_remarks", e.target.value)}
            className="dark:bg-gray-800 dark:border-gray-700"
            disabled={isLocked}
          />
        </section>
      )}
      {processType === "free_sample" && (
        <section className="space-y-2">
          <Label htmlFor="sample-remarks">
            Received Owner Remarks (Free Sample)
          </Label>
          <Input
            id="sample-remarks"
            value={form.document_remarks}
            onChange={(e) => updateField("document_remarks", e.target.value)}
            className="dark:bg-gray-800 dark:border-gray-700"
            placeholder="Enter remarks for free sample..."
            disabled={isLocked}
          />
        </section>
      )}
      {/* PURCHASE GOODS / JOB WORK FLOW (Unchanged) */}
      {(processType === "purchase_goods" ||
        processType === "job_work" ||
        processType === "Service & Expense") && (
        <section className="space-y-4 border p-4 rounded-lg dark:border-gray-700">
          <h3 className="font-semibold text-base">Inward Details</h3>

          {/* VENDOR SELECTION / DISPLAY */}
          <div className="space-y-2">
            <Label>Vendor</Label>
            {selectedVendor && form.po_number ? (
              <div className="flex items-center justify-between p-3 rounded-md bg-gray-100 dark:bg-gray-800 border dark:border-gray-700">
                <p className="font-medium truncate">{selectedVendor}</p>
                {isLocked ? (
                  <Button variant="outline" size="sm" disabled>
                    Locked
                  </Button>
                ) : (
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={handleVendorReset}
                    className="text-red-500 hover:text-red-700"
                  >
                    <X className="w-4 h-4" />
                  </Button>
                )}
              </div>
            ) : (
              <VendorSelect
                vendors={vendors}
                selectedVendor={selectedVendor}
                setSelectedVendor={(name) => {
                  setSelectedVendor(name);
                  // Reset PO if vendor changes
                  updateField("po_number", "");
                  setInvoiceData([]);
                }}
                isLocked={isLocked}
              />
            )}
          </div>

          {/* PO SELECTION / DISPLAY */}
          <div className="space-y-2">
            <Label>Purchase Order</Label>

            {/* Selected PO Display */}
            {form.po_number ? (
              <div className="space-y-2.5">
                <div className="p-3 rounded-md bg-green-50 dark:bg-green-950/50 flex flex-wrap justify-between items-center gap-2 border border-green-200 dark:border-green-800">
                  <div className="flex items-center gap-2">
                    <p className="text-xs text-green-600 dark:text-green-400 font-medium">
                      Selected PO:
                    </p>
                    <a
                      href={`/procurement/po-processing/${form.po_number}`}
                      target="_blank"
                      className="font-semibold text-green-800 dark:text-green-300 underline hover:text-green-900 dark:hover:text-green-100 truncate"
                    >
                      {form.po_number}
                    </a>
                  </div>

                  <div className="flex items-center gap-2">
                    {isLocked ? (
                      <Button variant="outline" size="sm" disabled>
                        Locked
                      </Button>
                    ) : (
                      <Button
                        variant="destructive"
                        size="sm"
                        onClick={() => {
                          updateField("po_number", "");
                          setInvoiceData([]);
                          setSelectedDeliveryLabel("");
                          setDeliveryOptions([]);
                        }}
                      >
                        Change
                      </Button>
                    )}
                  </div>
                </div>

                {/* Delivery Part Selection (Connect to mr_delivery_timeline) */}
                {deliveryOptions.length > 0 && (
                  <div className="p-3 rounded-lg border border-pink-200 dark:border-pink-900/50 bg-gradient-to-r from-pink-50/60 to-rose-50/40 dark:from-pink-950/20 dark:to-rose-950/20 space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-pink-900 dark:text-pink-300">
                        <Package className="w-3.5 h-3.5 text-pink-600" />
                        Delivery Milestone Part (mr_delivery_timeline)
                      </div>
                      {selectedDeliveryObj ? (
                        (isAlreadyVerified || isLocked || hasSavedItemsFromEntry) && !selectedDeliveryObj.actual_dispatch_date ? (
                          <span className="text-[10px] font-semibold text-zinc-700 bg-zinc-100 dark:bg-zinc-800 px-2 py-0.5 rounded-full border border-zinc-200 dark:border-zinc-700 flex items-center gap-1">
                            {selectedDeliveryLabel} (Historical Inward)
                          </span>
                        ) : selectedDeliveryObj.actual_dispatch_date ? (
                          <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-100 dark:bg-emerald-950/60 dark:text-emerald-300 px-2 py-0.5 rounded-full border border-emerald-300 dark:border-emerald-800 flex items-center gap-1">
                            <Truck className="w-3 h-3 text-emerald-600" />
                            {selectedDeliveryLabel}: Dispatched ({selectedDeliveryObj.actual_dispatch_date})
                          </span>
                        ) : (
                          <span className="text-[10px] font-semibold text-amber-700 bg-amber-100 dark:bg-amber-950/60 dark:text-amber-300 px-2 py-0.5 rounded-full border border-amber-300 dark:border-amber-800 flex items-center gap-1">
                            <AlertTriangle className="w-3 h-3 text-amber-600" />
                            {selectedDeliveryLabel}: No Dispatch Date
                          </span>
                        )
                      ) : selectedDeliveryLabel === "DEFAULT_ALL" ? (
                        <span className="text-[10px] text-zinc-600 bg-zinc-100 dark:bg-zinc-800 px-2 py-0.5 rounded-full font-medium">
                          Default Flow (Admin All PO SKUs)
                        </span>
                      ) : (
                        <span className="text-[10px] text-rose-600 bg-rose-50 dark:bg-rose-950 px-2 py-0.5 rounded-full font-medium border border-rose-200">
                          {isFetchingDeliveries ? "Loading milestones..." : "Milestone Required"}
                        </span>
                      )}
                    </div>

                    <Select
                      value={selectedDeliveryLabel || ""}
                      onValueChange={(val) => handleSelectDeliveryPart(val)}
                      disabled={isLocked}
                    >
                      <SelectTrigger className="w-full bg-white dark:bg-zinc-900 border-pink-200 dark:border-pink-800 text-xs h-9">
                        <SelectValue placeholder="Select Delivery Milestone (Required)" />
                      </SelectTrigger>
                      <SelectContent>
                        {isDefaultFlowAllowed && (
                          <SelectItem value="DEFAULT_ALL">
                            <span className="font-semibold text-slate-800 dark:text-slate-200">
                              Default Flow (All Open PO SKUs &amp; Balances)
                            </span>
                            <span className="text-[10px] text-muted-foreground ml-2">
                              [Admin Flow]
                            </span>
                          </SelectItem>
                        )}
                        {deliveryOptions.map((del: any) => (
                          <SelectItem key={del.delivery_label} value={del.delivery_label}>
                            <div className="flex items-center gap-2">
                              <span className="font-semibold text-zinc-900 dark:text-zinc-100">{del.delivery_label}</span>
                              <span className="text-zinc-500">
                                (Planned: {del.delivery_date || del.revised_delivery_date}, {del.items.length} SKUs)
                              </span>
                              {del.actual_dispatch_date ? (
                                <span className="text-emerald-600 dark:text-emerald-400 font-semibold text-[11px] flex items-center gap-1">
                                  🚚 Dispatched: {del.actual_dispatch_date}
                                </span>
                              ) : (
                                <span className="text-amber-600 dark:text-amber-400 font-medium text-[11px] flex items-center gap-1">
                                  ⚠️ No Dispatch Date
                                </span>
                              )}
                            </div>
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>

                    {/* Warning banner when selected delivery milestone has no Actual Dispatch Date */}
                    {isSelectedDeliveryMissingDispatch && (
                      <div className="text-[11px] text-amber-900 dark:text-amber-200 bg-amber-50/90 dark:bg-amber-950/40 p-2.5 rounded-md border border-amber-300 dark:border-amber-800 flex flex-wrap items-center justify-between gap-2 shadow-xs">
                        <div className="flex items-center gap-1.5 flex-1 min-w-[200px]">
                          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                          <span>
                            <strong>{selectedDeliveryLabel}</strong> has not been marked as dispatched with an Actual Dispatch Date. Items will not appear below until recorded in PO Tracker.
                          </span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <a
                            href={`/procurement/po-timeline-monitor?search=${encodeURIComponent(form.po_number)}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 h-6 px-2 text-[10px] bg-blue-600 text-white rounded font-semibold hover:bg-blue-700 transition-colors shadow-xs"
                          >
                            <ExternalLink className="w-3 h-3" />
                            Open PO Tracker
                          </a>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => fetchDeliveries(true)}
                            disabled={isFetchingDeliveries}
                            className="h-6 px-2 text-[10px] bg-white dark:bg-zinc-900 border-amber-300 text-amber-800 dark:text-amber-200 hover:bg-amber-100 font-semibold gap-1"
                          >
                            <Loader2 className={cn("w-3 h-3", isFetchingDeliveries && "animate-spin")} />
                            Refresh
                          </Button>
                        </div>
                      </div>
                    )}

                    {/* Highlight prompt when vendor has dispatched milestone and user hasn't selected a valid dispatched milestone */}
                    {deliveryOptions.some((d: any) => d.actual_dispatch_date || d.is_dispatched) &&
                      (!selectedDeliveryLabel || isSelectedDeliveryMissingDispatch) && (
                        <div className="text-[11px] text-blue-700 dark:text-blue-400 bg-blue-50/80 dark:bg-blue-950/40 p-2 rounded border border-blue-200 dark:border-blue-800 flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <Truck className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                            <span>
                              Vendor dispatched milestone detected:{" "}
                              <strong>{deliveryOptions.find((d: any) => d.actual_dispatch_date || d.is_dispatched)?.delivery_label}</strong>
                              {deliveryOptions.find((d: any) => d.actual_dispatch_date || d.is_dispatched)?.actual_dispatch_date && (
                                <> on {deliveryOptions.find((d: any) => d.actual_dispatch_date || d.is_dispatched)?.actual_dispatch_date}</>
                              )}. Select it to auto-populate planned items.
                            </span>
                          </div>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              const disp = deliveryOptions.find((d: any) => d.actual_dispatch_date || d.is_dispatched);
                              if (disp) handleSelectDeliveryPart(disp.delivery_label);
                            }}
                            className="h-6 px-2 text-[10px] bg-white dark:bg-zinc-900 border-blue-300 text-blue-700 hover:bg-blue-100 shrink-0 font-semibold"
                          >
                            Select Dispatched Part
                          </Button>
                        </div>
                      )}
                  </div>
                )}
              </div>
            ) : selectedVendor ? (
              // PO Selection
              <POSelect
                poList={poList}
                selectedVendor={selectedVendor}
                onSelectPO={handlePoSelection}
                poLoading={poLoading}
                isLocked={isLocked}
              />
            ) : (
              <Input
                placeholder="Select a vendor first"
                disabled
                className="dark:bg-gray-800 dark:border-gray-700"
              />
            )}
          </div>

          <div className="space-y-2 pt-2">
            {" "}
            <Label htmlFor="inward-remarks">
              Inward Remarks (PO/Job Work)
            </Label>{" "}
            <Input
              id="inward-remarks"
              value={form.remarks}
              onChange={(e) => updateField("remarks", e.target.value)}
              className="dark:bg-gray-800 dark:border-gray-700"
              placeholder="Add any specific remarks for this inward process..."
              disabled={isLocked}
            />{" "}
          </div>

          {/* 🆕 Identified Items section for purchase_goods / job_work */}
          {form.po_number && entry?.is_inward !== false && (
            <div className="mt-6 space-y-4 border-t pt-4 border-slate-100 dark:border-slate-800">
              <section className="bg-emerald-50/20 dark:bg-emerald-900/10 border border-emerald-100 dark:border-emerald-800/50 rounded-xl overflow-hidden shadow-sm">
                <Accordion
                  type="single"
                  collapsible
                  defaultValue={!isLocked ? "inward-receipt" : ""}
                  className="w-full"
                >
                  <AccordionItem value="inward-receipt" className="border-none">
                    <AccordionTrigger className="px-5 py-4 hover:no-underline hover:bg-emerald-50/40 transition-colors group">
                      <div className="flex items-center gap-3 w-full">
                        <div className="bg-emerald-100 dark:bg-emerald-900/40 p-2 rounded-lg group-hover:scale-110 transition-transform">
                          <ShieldCheck className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
                        </div>
                        <div className="text-left flex-1">
                          <span className="block font-bold text-slate-800 dark:text-slate-100 text-sm">
                            Received Items Verification
                            {!isLocked && !(entry?.identified_items?.length > 0)
                              ? " (Edit Mode)"
                              : " (View)"}
                          </span>
                          <span className="text-[11px] text-emerald-600 dark:text-emerald-500 font-medium">
                            {isFetchingReceipt
                              ? "Loading from PO..."
                              : isSelectedDeliveryMissingDispatch
                              ? "⚠️ Awaiting Actual Dispatch Date in PO Tracker"
                              : `${
                                  (verifiedItems || []).filter(
                                    (i: any) => !i.is_other_charge,
                                  ).length
                                } SKUs from PO`}
                          </span>
                        </div>
                        <div className="flex gap-4 mr-4">
                          {(() => {
                            const currentReceivedAmt = (verifiedItems || [])
                              .filter((i: any) => !i.is_other_charge)
                              .reduce(
                                (sum: number, i: any) =>
                                  sum +
                                  (i.received_qty ?? i.qty ?? 0) * (i.rate ?? 0),
                                0,
                              );

                            // If we have a snapshot, `previouslyReceivedAmount` is already the true historical previous!
                            // If we DON'T have a snapshot (a legacy saved entry before this update),
                            // we must still do the math to rewind Tally's live state.
                            const hasSavedItems =
                              entry?.identified_items?.length > 0 &&
                              form.po_number === entry?.po_number;
                            const hasSnapshot = entry?.identified_items?.some(
                              (i: any) => i.__snapshot__,
                            );
                            const isLegacyReadMode =
                              isLocked && hasSavedItems && !hasSnapshot;

                            const displayPrevReceived = isLegacyReadMode
                              ? Math.max(
                                  0,
                                  previouslyReceivedAmount - currentReceivedAmt,
                                )
                              : previouslyReceivedAmount;

                            return (
                              <>
                                <div className="flex flex-col items-end justify-center">
                                  <span className="text-[9px] uppercase font-bold text-slate-500 tracking-wider">
                                    Total PO Amt
                                  </span>
                                  <span className="font-mono text-xs font-bold text-slate-700 dark:text-slate-300">
                                    ₹
                                    {totalPoAmount.toLocaleString("en-IN", {
                                      maximumFractionDigits: 2,
                                    })}
                                  </span>
                                </div>

                                <div className="w-px bg-slate-200 dark:bg-slate-700 h-8 self-center" />

                                <div className="flex flex-col items-end justify-center">
                                  <span className="text-[9px] uppercase font-bold text-slate-500 tracking-wider">
                                    Advance Paid
                                  </span>
                                  <span className="font-mono text-xs font-bold text-blue-600 dark:text-blue-400">
                                    ₹
                                    {advancePaid.toLocaleString("en-IN", {
                                      maximumFractionDigits: 2,
                                    })}
                                  </span>
                                </div>

                                <div className="w-px bg-slate-200 dark:bg-slate-700 h-8 self-center" />

                                <div className="flex flex-col items-end justify-center">
                                  <span className="text-[9px] uppercase font-bold text-slate-500 tracking-wider">
                                    Prev Received
                                  </span>
                                  <span className="font-mono text-xs font-bold text-purple-600 dark:text-purple-400">
                                    ₹
                                    {displayPrevReceived.toLocaleString("en-IN", {
                                      maximumFractionDigits: 2,
                                    })}
                                  </span>
                                </div>

                                <div className="w-px bg-slate-200 dark:bg-slate-700 h-8 self-center" />

                                <div className="flex flex-col items-end justify-center">
                                  <span className="text-[9px] uppercase font-bold text-slate-500 tracking-wider">
                                    Balance Amt
                                  </span>
                                  <span className="font-mono text-xs font-bold text-orange-600 dark:text-orange-400">
                                    ₹
                                    {poBalanceAmount.toLocaleString("en-IN", {
                                      maximumFractionDigits: 2,
                                    })}
                                  </span>
                                </div>

                                <div className="w-px bg-slate-200 dark:bg-slate-700 h-8 self-center" />

                                <div className="flex flex-col items-end justify-center">
                                  <span className="text-[9px] uppercase font-bold text-slate-500 tracking-wider">
                                    Current Received
                                  </span>
                                  <span className="font-mono text-[13px] font-black text-emerald-600 dark:text-emerald-400 bg-emerald-100 dark:bg-emerald-900/40 px-1.5 py-0.5 rounded">
                                    ₹
                                    {currentReceivedAmt.toLocaleString("en-IN", {
                                      maximumFractionDigits: 2,
                                    })}
                                  </span>
                                </div>
                              </>
                            );
                          })()}
                        </div>
                      </div>
                    </AccordionTrigger>
                    <AccordionContent className="px-5 pb-5">
                      {isFetchingReceipt ? (
                        <div className="flex justify-center p-8 bg-slate-50/50 rounded-xl border border-dashed text-slate-400 items-center gap-2">
                          <Loader2 className="h-5 w-5 animate-spin" />
                          <span>Fetching SKUs from PO...</span>
                        </div>
                      ) : isSelectedDeliveryMissingDispatch ? (
                        <div className="p-8 text-center border-2 border-dashed border-amber-300 dark:border-amber-800 rounded-xl bg-amber-50/60 dark:bg-amber-950/20 flex flex-col items-center gap-3 mt-1">
                          <div className="w-12 h-12 rounded-full bg-amber-100 dark:bg-amber-900/50 flex items-center justify-center text-amber-600 dark:text-amber-400">
                            <AlertTriangle className="h-6 w-6" />
                          </div>
                          <div className="space-y-1 max-w-lg">
                            <h4 className="text-sm font-bold text-amber-900 dark:text-amber-200">
                              Actual Dispatch Date Required in PO Tracker
                            </h4>
                            <p className="text-xs text-amber-800/80 dark:text-amber-300/80 leading-relaxed">
                              Delivery milestone <strong className="underline">{selectedDeliveryLabel}</strong> has not been marked as dispatched.
                              To verify received items and track vendor delay/mistake against the original timeline, you must first record the <strong>Actual Dispatch Date</strong> in PO Tracker.
                            </p>
                          </div>
                          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                            <a
                              href={`/procurement/po-timeline-monitor?search=${encodeURIComponent(form.po_number)}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg bg-blue-600 hover:bg-blue-700 text-white shadow-sm transition-colors"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                              Open PO Tracker for {form.po_number}
                            </a>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => fetchDeliveries(true)}
                              disabled={isFetchingDeliveries}
                              className="h-8 text-xs font-semibold border-amber-300 dark:border-amber-700 bg-white dark:bg-zinc-900 text-amber-900 dark:text-amber-200 hover:bg-amber-100 gap-1.5"
                            >
                              <Loader2 className={cn("w-3.5 h-3.5", isFetchingDeliveries && "animate-spin")} />
                              Refresh Deliveries
                            </Button>
                          </div>
                        </div>
                      ) : (verifiedItems || []).filter(
                          (i: any) => !i.is_other_charge,
                        ).length === 0 ? (
                        <div className="p-10 text-center border-2 border-dashed rounded-xl bg-slate-50/30 flex flex-col items-center gap-2">
                          <Search className="h-8 w-8 text-slate-300" />
                          <p className="text-sm text-slate-500 italic max-w-[240px]">
                            No SKUs found for this PO / delivery milestone. Ensure MR is linked
                            correctly.
                          </p>
                        </div>
                      ) : (
                        <div className="overflow-hidden border rounded-lg bg-white dark:bg-slate-950 mt-1">
                          <Table>
                            <TableHeader className="bg-slate-50 dark:bg-slate-900 font-sans">
                              <TableRow>
                                <TableHead className="w-[56px] text-[10px] uppercase font-bold py-2">
                                  Img
                                </TableHead>
                                <TableHead className="text-[10px] uppercase font-bold py-2">
                                  SKU / Product
                                </TableHead>
                                <TableHead className="text-center text-[10px] uppercase font-bold">
                                  Ordered
                                </TableHead>
                                {!(
                                  isLocked || entry?.identified_items?.length > 0
                                ) && (
                                  <TableHead className="text-center text-[10px] uppercase font-bold">
                                    Bal. Qty
                                  </TableHead>
                                )}
                                <TableHead className="text-center text-[10px] uppercase font-bold">
                                  Received
                                </TableHead>
                                <TableHead className="text-center text-[10px] uppercase font-bold">
                                  Rate
                                </TableHead>
                                <TableHead className="text-center text-[10px] uppercase font-bold">
                                  Value
                                </TableHead>
                                {!isLocked &&
                                  !(entry?.identified_items?.length > 0) && (
                                    <TableHead className="w-[50px]"></TableHead>
                                  )}
                              </TableRow>
                            </TableHeader>
                            <TableBody className="font-sans">
                              {verifiedItems
                                .filter((i: any) => !i.is_other_charge)
                                .map((item: any, idx: number) => (
                                  <TableRow
                                    key={idx}
                                    className="h-12 border-slate-50 dark:border-slate-900"
                                  >
                                    {/* Image */}
                                    <TableCell className="py-2">
                                      {item.image_url ? (
                                        <Popover>
                                          <PopoverTrigger asChild>
                                            <div className="relative w-11 h-11 border rounded-lg overflow-hidden cursor-zoom-in hover:border-emerald-500 transition-colors bg-slate-50">
                                              <img
                                                src={item.image_url}
                                                alt={item.product_name}
                                                className="w-full h-full object-cover"
                                              />
                                            </div>
                                          </PopoverTrigger>
                                          <PopoverContent className="w-72 p-0 border-none bg-transparent shadow-none">
                                            <div className="bg-white dark:bg-slate-900 p-2 rounded-xl border-4 border-emerald-500/20 shadow-2xl flex flex-col items-center">
                                              <div className="w-full aspect-square bg-slate-50 rounded-lg flex items-center justify-center overflow-hidden">
                                                <img
                                                  src={item.image_url}
                                                  alt={item.product_name}
                                                  className="max-w-full max-h-full object-contain"
                                                />
                                              </div>
                                              <p className="mt-2 text-[10px] text-muted-foreground font-bold pb-1 uppercase tracking-wider">
                                                {item.sku}
                                              </p>
                                            </div>
                                          </PopoverContent>
                                        </Popover>
                                      ) : (
                                        <div className="w-11 h-11 bg-slate-100 rounded-lg flex items-center justify-center border border-dashed">
                                          <Search className="h-4 w-4 text-slate-300" />
                                        </div>
                                      )}
                                    </TableCell>
                                    {/* SKU / Product info */}
                                    <TableCell className="py-2">
                                      <div className="flex flex-col">
                                        <span className="font-black text-[12px] font-mono line-clamp-1 text-slate-800 dark:text-slate-200">
                                          {item.sku}
                                        </span>
                                        <span className="text-[10px] text-muted-foreground line-clamp-1">
                                          {item.product_name}
                                        </span>
                                        {item.is_job_work && (
                                          <span className="text-[8px] bg-purple-100 text-purple-700 rounded px-1 w-fit">
                                            Job Work ← {item.parent_sku}
                                          </span>
                                        )}
                                      </div>
                                    </TableCell>
                                    {/* Ordered qty */}
                                    <TableCell className="text-center">
                                      <span className="text-[11px] font-mono font-medium text-slate-600 dark:text-slate-400">
                                        {item.expected_qty != null
                                          ? item.expected_qty
                                          : "—"}
                                        {item.uom && (
                                          <span className="text-[9px] opacity-60 ml-0.5">
                                            {item.uom}
                                          </span>
                                        )}
                                      </span>
                                    </TableCell>
                                    {/* Balance qty from OPO (only show if not locked/identified) */}
                                    {!(
                                      isLocked ||
                                      entry?.identified_items?.length > 0
                                    ) && (
                                      <TableCell className="text-center">
                                        <span
                                          className={`text-[11px] font-mono font-bold ${
                                            item.balance_qty != null &&
                                            item.balance_qty <= 0
                                              ? "text-red-500"
                                              : "text-slate-500"
                                          }`}
                                        >
                                          {item.balance_qty != null
                                            ? item.balance_qty
                                            : "—"}
                                          {item.uom && (
                                            <span className="text-[9px] opacity-60 ml-0.5">
                                              {item.uom}
                                            </span>
                                          )}
                                        </span>
                                      </TableCell>
                                    )}
                                    {/* Received qty — editable */}
                                    <TableCell className="text-center">
                                      {!isLocked &&
                                      !(entry?.identified_items?.length > 0) ? (
                                        <div className="flex items-center justify-center gap-1">
                                          <Input
                                            type="number"
                                            min={0}
                                            value={
                                              item.received_qty ?? item.qty ?? ""
                                            }
                                            onChange={(e) => {
                                              const newQty =
                                                parseFloat(e.target.value) || 0;
                                              setVerifiedItems((prev: any[]) =>
                                                prev.map((pi: any, i: number) =>
                                                  i === idx
                                                    ? {
                                                        ...pi,
                                                        received_qty: newQty,
                                                        qty: newQty,
                                                        total_amount:
                                                          newQty * (pi.rate ?? 0),
                                                      }
                                                    : pi,
                                                ),
                                              );
                                            }}
                                            className="h-8 w-20 text-center text-xs font-mono"
                                          />
                                          {item.uom && (
                                            <span className="text-[10px] text-slate-500 font-medium w-8 text-left">
                                              {item.uom}
                                            </span>
                                          )}
                                        </div>
                                      ) : (
                                        <span className="font-mono text-xs font-bold text-emerald-700">
                                          {item.received_qty ?? item.qty ?? "—"}
                                          {item.uom && (
                                            <span className="text-[9px] opacity-60 ml-0.5">
                                              {item.uom}
                                            </span>
                                          )}
                                        </span>
                                      )}
                                    </TableCell>
                                    {/* Rate */}
                                    <TableCell className="text-center">
                                      <span className="text-[11px] font-mono text-slate-600 dark:text-slate-400">
                                        {item.rate != null
                                          ? `₹${Number(item.rate).toLocaleString(
                                              "en-IN",
                                            )}`
                                          : "—"}
                                      </span>
                                    </TableCell>
                                    {/* Value = received_qty * rate */}
                                    <TableCell className="text-center">
                                      <span className="text-[11px] font-mono font-bold text-emerald-700 dark:text-emerald-400">
                                        {item.rate != null
                                          ? `₹${(
                                              (item.received_qty ?? item.qty ?? 0) *
                                              item.rate
                                            ).toLocaleString("en-IN")}`
                                          : "—"}
                                      </span>
                                    </TableCell>
                                    {/* Remove */}
                                    {!isLocked &&
                                      !(entry?.identified_items?.length > 0) && (
                                        <TableCell className="text-right">
                                          <Button
                                            variant="ghost"
                                            size="sm"
                                            onClick={() =>
                                              setVerifiedItems((prev: any[]) =>
                                                prev.filter(
                                                  (_: any, i: number) => i !== idx,
                                                ),
                                              )
                                            }
                                            className="text-slate-400 hover:text-red-500 hover:bg-red-50 h-8 w-8 p-0"
                                          >
                                            <X className="h-4 w-4" />
                                          </Button>
                                        </TableCell>
                                      )}
                                  </TableRow>
                                ))}
                            </TableBody>
                          </Table>
                        </div>
                      )}
                    </AccordionContent>
                  </AccordionItem>
                </Accordion>
                {!isLocked && !(entry?.identified_items?.length > 0) && (
                  <div className="bg-amber-50/50 dark:bg-amber-900/10 p-3 border-t border-amber-100/50 flex gap-2 items-start">
                    <Info className="h-4 w-4 text-amber-600 mt-0.5 flex-shrink-0" />
                    <p className="text-[10px] text-amber-800 dark:text-amber-400 leading-normal">
                      <b>Verification:</b> Remove SKUs not physically present in the
                      parcel. Edit received qty if this is a partial delivery.
                    </p>
                  </div>
                )}
              </section>

              {/* ── JOB WORK INWARD NOTIFICATION ── */}
              {processType === "job_work" && hasJobWorkPlan && (
                <div className="bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs">
                  <div className="flex items-center gap-3">
                    <div className="p-2 bg-indigo-600 text-white rounded-xl shadow-xs shrink-0">
                      <Boxes className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h4 className="font-bold text-xs uppercase text-indigo-950 dark:text-indigo-200">
                          Job Work Plan #{entry?.job_work_plan_id || ""}
                        </h4>
                        {entry?.job_work_plan_name && (
                          <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                            • {entry.job_work_plan_name}
                          </span>
                        )}
                        {entry?.job_work_plan_id && (
                          <Link
                            href={`/worker-task-master/job-work-plan/${entry.job_work_plan_id}`}
                            className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-600 hover:text-indigo-800 underline ml-1"
                          >
                            Open Plan
                            <ExternalLink className="w-3 h-3" />
                          </Link>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500 font-medium mt-0.5">
                        GRN upload is automatically bypassed. QC routing and Tally Production Entry will be completed in the Job Work Plan details view.
                      </p>
                    </div>
                  </div>
                  <Badge className="bg-indigo-100 text-indigo-800 border-indigo-300 font-bold text-xs px-2.5 py-1 shrink-0">
                    Total Inward Qty: {totalJobWorkQty} Units
                  </Badge>
                </div>
              )}
              {processType === "job_work" && !hasJobWorkPlan && (
                <div className="bg-amber-50/80 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs">
                  <div className="flex items-center gap-3">
                    <div className="p-2 bg-amber-500 text-white rounded-xl shadow-xs shrink-0">
                      <AlertTriangle className="w-4 h-4" />
                    </div>
                    <div>
                      <h4 className="font-bold text-xs uppercase text-amber-950 dark:text-amber-200">
                        Legacy Job Work Gate Entry
                      </h4>
                      <p className="text-[11px] text-amber-800 dark:text-amber-300 font-medium mt-0.5">
                        This gate entry is not assigned to any Job Work Plan (Legacy Data). It functions as a standalone inward with standard QC and GRN processing.
                      </p>
                    </div>
                  </div>
                  <Badge className="bg-amber-100 text-amber-800 border-amber-300 font-bold text-xs px-2.5 py-1 shrink-0">
                    Legacy / Standalone QC
                  </Badge>
                </div>
              )}
            </div>
          )}
        </section>
      )}
      {/* CASH PURCHASE UNREGISTERED FLOW (NEW) */}
      {processType === "cash_purchase_unregistered" && (
        <section className="space-y-4 border p-4 rounded-lg dark:border-gray-700">
          <h3 className="font-semibold text-base">Cash Purchase Details</h3>

          {/* PROVISIONAL VENDOR SELECTION */}
          <div className="space-y-2">
            <Label>Provisional Vendor</Label>
            {selectedVendor && selectedProVendorId ? (
              <div className="flex items-center justify-between p-3 rounded-md bg-gray-100 dark:bg-gray-800 border dark:border-gray-700">
                <p className="font-medium truncate">{selectedVendor}</p>
                {!isLocked && (
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={handleVendorReset}
                    className="text-red-500 hover:text-red-700"
                  >
                    <X className="w-4 h-4" />
                  </Button>
                )}
              </div>
            ) : (
              <VendorSelect
                vendors={proVendors}
                selectedVendor={selectedVendor}
                setSelectedVendor={(name) => {
                  const vendor = proVendors.find((v: any) => v.name === name);
                  if (vendor) {
                    setSelectedVendor(name);
                    setSelectedProVendorId(vendor.id);
                  }
                }}
                isLocked={isLocked}
              />
            )}
          </div>

          {/* PURCHASE LIST SELECTION */}
          <div className="space-y-2">
            <Label>Purchase List</Label>
            {selectedPurchaseListId ? (
              <div className="p-3 rounded-md bg-green-50 dark:bg-green-950/50 flex justify-between items-center border border-green-200 dark:border-green-800">
                <p className="font-semibold text-green-800 dark:text-green-300">
                  List #{selectedPurchaseListId}{" "}
                  {purchaseLists.find((l) => l.id == selectedPurchaseListId)
                    ?.title &&
                    `- ${purchaseLists.find((l) => l.id == selectedPurchaseListId)
                      ?.title}`}
                </p>
                {!isLocked && (
                  <Button
                    variant="destructive"
                    size="sm"
                    onClick={() => {
                      setSelectedPurchaseListId(null);
                      updateField("po_number", "");
                    }}
                  >
                    Change
                  </Button>
                )}
              </div>
            ) : (
              <PurchaseListSelect
                purchaseLists={purchaseLists}
                selectedVendorId={selectedProVendorId}
                loading={proLoading}
                isLocked={isLocked}
                onSelect={(id: any) => {
                  setSelectedPurchaseListId(id);
                  // Store the ID in po_number for compatibility with existing Invoice upload & detail fetch
                  updateField("po_number", id.toString());
                }}
              />
            )}
          </div>

          {/* 🆕 CONSOLIDATED VERIFICATION SECTION */}
          {(selectedPurchaseListId ||
            (entry?.identified_items && entry.identified_items.length > 0)) && (
            <div className="mt-8 space-y-4 border-t pt-6 border-slate-100 dark:border-slate-800">
              <section className="bg-emerald-50/20 dark:bg-emerald-900/10 border border-emerald-100 dark:border-emerald-800/50 rounded-xl overflow-hidden shadow-sm">
                <Accordion
                  type="single"
                  collapsible
                  defaultValue={!isLocked ? "receipt" : ""}
                  className="w-full"
                >
                  <AccordionItem value="receipt" className="border-none">
                    <AccordionTrigger className="px-5 py-4 hover:no-underline hover:bg-emerald-50/40 transition-colors group">
                      <div className="flex items-center gap-3 w-full">
                        <div className="bg-emerald-100 dark:bg-emerald-900/40 p-2 rounded-lg group-hover:scale-110 transition-transform">
                          <ShieldCheck className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
                        </div>
                        <div className="text-left flex-1">
                          <span className="block font-bold text-slate-800 dark:text-slate-100 text-sm">
                            Gate Verified Receipt{" "}
                            {!isLocked && !(entry?.identified_items?.length > 0)
                              ? "(Editor Mode)"
                              : "(Click to view items)"}
                          </span>
                          <span className="text-[11px] text-emerald-600 dark:text-emerald-500 font-medium font-sans">
                            {(verifiedItems || []).length} items confirmed at gate
                          </span>
                        </div>
                        <div className="mr-8 bg-emerald-600 text-white px-3 py-1 rounded-lg text-xs font-bold shadow-sm font-mono">
                          Total: ₹
                          {(verifiedItems || [])
                            .reduce(
                              (sum, item) => sum + Number(item.total_amount || 0),
                              0,
                            )
                            .toLocaleString()}
                        </div>
                      </div>
                    </AccordionTrigger>
                    <AccordionContent className="px-5 pb-5">
                      {isFetchingReceipt ? (
                        <div className="flex justify-center p-8 bg-slate-50/50 rounded-xl border border-dashed text-slate-400 items-center gap-2">
                          <Loader2 className="h-5 w-5 animate-spin" />
                          <span>Fetching verified items...</span>
                        </div>
                      ) : (verifiedItems || []).length === 0 ? (
                        <div className="p-10 text-center border-2 border-dashed rounded-xl bg-slate-50/30 flex flex-col items-center gap-2">
                          <Search className="h-8 w-8 text-slate-300" />
                          <p className="text-sm text-slate-500 italic max-w-[240px]">
                            No reviewed items found. Ensure shopping transactions
                            are "Reviewed".
                          </p>
                        </div>
                      ) : (
                        <div className="overflow-hidden border rounded-lg bg-white dark:bg-slate-950 mt-1">
                          <Table>
                            <TableHeader className="bg-slate-50 dark:bg-slate-900 font-sans">
                              <TableRow>
                                <TableHead className="w-[100px] text-[10px] uppercase font-bold py-2">
                                  Image
                                </TableHead>
                                <TableHead className="text-[10px] uppercase font-bold py-2">
                                  Product / SKU
                                </TableHead>
                                <TableHead className="text-center text-[10px] uppercase font-bold">
                                  Verified Qty
                                </TableHead>
                                <TableHead className="text-right text-[10px] uppercase font-bold">
                                  Amount
                                </TableHead>
                                {!isLocked &&
                                  !(entry?.identified_items?.length > 0) && (
                                    <TableHead className="w-[60px]"></TableHead>
                                  )}
                              </TableRow>
                            </TableHeader>
                            <TableBody className="font-sans">
                              {verifiedItems.map((item, idx) => (
                                <TableRow
                                  key={idx}
                                  className="h-10 border-slate-50 dark:border-slate-900"
                                >
                                  <TableCell className="py-2">
                                    {item.is_other_charge ? (
                                      <div className="w-12 h-12 bg-indigo-50 dark:bg-indigo-900/20 rounded-lg flex items-center justify-center border border-indigo-200">
                                        <Info className="h-5 w-5 text-indigo-400" />
                                      </div>
                                    ) : item.image_url ? (
                                      <Popover>
                                        <PopoverTrigger asChild>
                                          <div className="relative w-12 h-12 border rounded-lg overflow-hidden cursor-zoom-in hover:border-emerald-500 transition-colors bg-slate-50">
                                            <img
                                              src={item.image_url}
                                              alt={item.product_name}
                                              className="w-full h-full object-cover"
                                            />
                                          </div>
                                        </PopoverTrigger>
                                        <PopoverContent className="w-80 p-0 border-none bg-transparent shadow-none shadow-emerald-500/10">
                                          <div className="bg-white dark:bg-slate-900 p-2 rounded-xl border-4 border-emerald-500/20 shadow-2xl flex flex-col items-center">
                                            <div className="w-full aspect-square bg-slate-50 dark:bg-slate-950 rounded-lg flex items-center justify-center overflow-hidden border border-slate-100 dark:border-slate-800">
                                              <img
                                                src={item.image_url}
                                                alt={item.product_name}
                                                className="max-w-full max-h-full object-contain"
                                              />
                                            </div>
                                            <div className="mt-3 text-center text-[10px] text-muted-foreground font-bold pb-1 uppercase tracking-wider">
                                              {item.sku}
                                            </div>
                                          </div>
                                        </PopoverContent>
                                      </Popover>
                                    ) : (
                                      <div className="w-12 h-12 bg-slate-100 dark:bg-slate-800 rounded-lg flex items-center justify-center border border-dashed border-slate-300">
                                        <Search className="h-4 w-4 text-slate-300" />
                                      </div>
                                    )}
                                  </TableCell>
                                  <TableCell className="py-2">
                                    <div className="flex flex-col">
                                      <span
                                        className={`font-bold text-[12px] line-clamp-1 ${
                                          item.is_other_charge
                                            ? "text-indigo-600 dark:text-indigo-400"
                                            : "text-slate-700 dark:text-slate-300"
                                        }`}
                                      >
                                        {item.product_name}
                                      </span>
                                      <span className="font-mono text-[9px] text-muted-foreground uppercase opacity-70">
                                        {item.sku}
                                      </span>
                                    </div>
                                  </TableCell>
                                  <TableCell className="text-center text-xs font-semibold text-slate-600 dark:text-slate-400 font-mono">
                                    {!item.is_other_charge && (
                                      <>
                                        {item.qty}{" "}
                                        <span className="text-[10px] opacity-60 font-sans">
                                          {item.uom}
                                        </span>
                                      </>
                                    )}
                                    {item.is_other_charge && (
                                      <span className="text-[10px] text-slate-400 uppercase font-bold italic">
                                        Manual Add
                                      </span>
                                    )}
                                  </TableCell>
                                  <TableCell className="text-right text-xs font-mono font-bold text-emerald-600 dark:text-emerald-400">
                                    ₹{Number(item.total_amount).toLocaleString()}
                                  </TableCell>
                                  {!isLocked &&
                                    !(entry?.identified_items?.length > 0) && (
                                      <TableCell className="text-right">
                                        <Button
                                          variant="ghost"
                                          size="sm"
                                          onClick={() => {
                                            setVerifiedItems(
                                              verifiedItems.filter(
                                                (_, i) => i !== idx,
                                              ),
                                            );
                                          }}
                                          className="text-slate-400 hover:text-red-500 hover:bg-red-50 h-8 w-8 p-0"
                                        >
                                          <X className="h-4 w-4" />
                                        </Button>
                                      </TableCell>
                                    )}
                                </TableRow>
                              ))}
                              {!isLocked &&
                                !(entry?.identified_items?.length > 0) && (
                                  <TableRow className="bg-slate-50/50 dark:bg-slate-900/50 border-t-2 border-slate-200/50">
                                    <TableCell className="py-2">
                                      <div className="w-12 h-12 bg-indigo-50 dark:bg-indigo-900/20 rounded-lg flex items-center justify-center border border-dashed border-indigo-200">
                                        <Plus className="h-4 w-4 text-indigo-400" />
                                      </div>
                                    </TableCell>
                                    <TableCell className="py-2">
                                      <Input
                                        placeholder="Reason (e.g. Transport)"
                                        className="h-9 text-xs font-sans border-slate-200 focus:ring-indigo-500"
                                        value={otherChargeReason}
                                        onChange={(e) =>
                                          setOtherChargeReason(e.target.value)
                                        }
                                      />
                                    </TableCell>
                                    <TableCell className="py-2 text-center">
                                      <span className="text-[10px] text-slate-400 uppercase font-bold italic">
                                        Manual Add
                                      </span>
                                    </TableCell>
                                    <TableCell className="py-2 text-right">
                                      <div className="flex items-center gap-2 justify-end">
                                        <Input
                                          type="number"
                                          placeholder="₹ 0.00"
                                          className="h-9 w-24 text-right text-xs font-mono font-bold border-emerald-200 focus:ring-emerald-500"
                                          value={otherChargeAmount}
                                          onChange={(e) =>
                                            setOtherChargeAmount(e.target.value)
                                          }
                                        />
                                        <Button
                                          size="sm"
                                          onClick={handleAddOtherCharge}
                                          disabled={
                                            !otherChargeReason || !otherChargeAmount
                                          }
                                          className="h-9 w-9 p-0 bg-indigo-600 hover:bg-indigo-700 shadow-sm"
                                        >
                                          <Plus className="h-4 w-4" />
                                        </Button>
                                      </div>
                                    </TableCell>
                                    <TableCell></TableCell>
                                  </TableRow>
                                )}
                            </TableBody>
                          </Table>
                        </div>
                      )}
                    </AccordionContent>
                  </AccordionItem>
                </Accordion>
                {!isLocked && !(entry?.identified_items?.length > 0) && (
                  <div className="bg-amber-50/50 dark:bg-amber-900/10 p-3 border-t border-amber-100/50 dark:border-amber-800/50 flex gap-2 items-start">
                    <Info className="h-4 w-4 text-amber-600 mt-0.5 flex-shrink-0" />
                    <p className="text-[10px] text-amber-800 dark:text-amber-400 leading-normal">
                      <b>Verification Check:</b> Please remove any items if they are
                      physically missing from the parcel.
                    </p>
                  </div>
                )}
              </section>
            </div>
          )}

          <div className="space-y-2 pt-2">
            <Label htmlFor="cash-remarks">Remarks</Label>
            <Input
              id="cash-remarks"
              value={form.remarks}
              onChange={(e) => updateField("remarks", e.target.value)}
              className="dark:bg-gray-800 dark:border-gray-700"
              placeholder="Add any specific remarks for this purchase..."
              disabled={isLocked}
            />
          </div>
        </section>
      )}
      {/* 🆕 IMPREST LOGIC */}
      {[
        "purchase_goods",
        "job_work",
        "Service & Expense",
        "cash_purchase_unregistered",
      ].includes(processType) &&
        currentStatus === "received" && (
          <section className="space-y-4 border p-4 rounded-xl shadow-sm bg-orange-50/30 dark:bg-orange-950/20 border-orange-100 dark:border-orange-800/50">
            <div className="flex items-center space-x-2">
              <Checkbox
                id="imprest-paid"
                checked={isImprestPaid}
                onCheckedChange={(checked) => setIsImprestPaid(Boolean(checked))}
                disabled={isLocked}
                className="w-5 h-5 border-2 data-[state=checked]:bg-orange-500 data-[state=checked]:border-orange-500 border-gray-400"
              />
              <Label
                htmlFor="imprest-paid"
                className="font-semibold text-orange-900 dark:text-orange-200"
              >
                Paid through Imprest
              </Label>
            </div>

            {isImprestPaid && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3">
                <div className="space-y-2">
                  <Label>Person Paid</Label>
                  <Input
                    value={imprestPerson}
                    onChange={(e) => setImprestPerson(e.target.value)}
                    disabled={isLocked}
                    placeholder="Name of person paid"
                    className="bg-white dark:bg-gray-800"
                  />
                </div>
                <div className="space-y-2">
                  <Label>Amount</Label>
                  <Input
                    type="number"
                    value={imprestAmount}
                    onChange={(e) => setImprestAmount(e.target.value)}
                    disabled={isLocked}
                    placeholder="₹ 0.00"
                    className="bg-white dark:bg-gray-800 font-mono shadow-sm"
                  />
                </div>
                <div className="space-y-2">
                  <Label>Paid Date</Label>
                  <Input
                    type="date"
                    value={imprestDate}
                    onChange={(e) => setImprestDate(e.target.value)}
                    disabled={isLocked}
                    className="bg-white dark:bg-gray-800"
                  />
                </div>
                <div className="space-y-2">
                  <Label>Remarks</Label>
                  <Input
                    value={imprestRemarks}
                    onChange={(e) => setImprestRemarks(e.target.value)}
                    disabled={isLocked}
                    placeholder="Additional note (e.g., cash given manually)"
                    className="bg-white dark:bg-gray-800"
                  />
                </div>
              </div>
            )}
          </section>
        )}
      {/* INVOICE UPLOAD & LISTING (Modified) */}
      {shouldShowQCManager && (
        <div className="bg-emerald-50 dark:bg-emerald-950/40 p-5 rounded-2xl border-2 border-emerald-200 dark:border-emerald-800 shadow-sm">
          <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
            <div className="flex items-center gap-2">
              <div className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
              <h4 className="font-bold text-emerald-900 dark:text-emerald-200 uppercase tracking-tight">
                Step 2.5: Quality Control Batches
              </h4>
            </div>
            {entry?.qc_completed && (
              <Badge className="bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-900/60 dark:text-emerald-200 dark:border-emerald-700 font-bold text-xs">
                ✓ QC Completed
              </Badge>
            )}
          </div>

          {/* This is your new isolated component */}
          <QCBatchManager
            gateEntryId={entry.id}
            poNumber={form.po_number}
            location={entry?.location || form.location || "Ahmedabad"}
            materialType={entry?.material_type || ""}
            isQcCompleted={Boolean(entry?.qc_completed)}
            onComplete={() => {
              toast.success("QC Process Completed");
              reload?.(); // Safely refresh the entry data
            }}
          />
        </div>
      )}
      {/* INVOICE / GRN FLOW - Appears only if PO is selected */}
      {form.po_number && !isJobWorkOut && (
        <section className="space-y-6">
          {isAlreadyVerified ? (
            <>
              {/* --- SMART WORKFLOW SECTION --- */}
              <div className="flex flex-col gap-6">
                {/* 0. WAITING FOR RECEIPT APPROVAL BANNER */}
                {isWaitingApproval && (
                  <div className="bg-amber-50 dark:bg-amber-950/40 p-5 rounded-2xl border-2 border-amber-300 dark:border-amber-700 shadow-sm transition-all">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-3">
                      <div className="flex items-center gap-2">
                        <div className="h-3 w-3 rounded-full bg-amber-500 animate-pulse" />
                        <h4 className="font-bold text-amber-950 dark:text-amber-100 uppercase tracking-tight text-sm">
                          Waiting for Warehouse Receipt Approval
                        </h4>
                      </div>
                      <Badge className="bg-amber-100 text-amber-900 border border-amber-300 dark:bg-amber-900/60 dark:text-amber-200 w-fit text-[11px] font-bold">
                        {entry?.status === "qc_receipient_pending" ? "QC Batches Pending Confirmation" : "GRN Receipt Pending Confirmation"}
                      </Badge>
                    </div>

                    <div className="bg-white dark:bg-black/30 rounded-xl p-3.5 border border-amber-200 dark:border-amber-800 flex items-start gap-3">
                      <div className="p-2.5 rounded-lg bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300 shrink-0">
                        <Mail className="w-5 h-5" />
                      </div>
                      <div className="text-xs space-y-1.5 flex-1">
                        <p className="text-gray-900 dark:text-gray-100 font-semibold">
                          Approval Email Dispatched To: <span className="text-amber-700 dark:text-amber-400 font-bold">{approverDisplay.name}</span>{" "}
                          <span className="font-mono text-gray-500">({approverDisplay.email})</span>
                        </p>
                        <p className="text-gray-600 dark:text-gray-400 leading-relaxed">
                          {entry?.pending_approval?.message || `Awaiting approval click on 'Mark as Received' or 'Approve QC Batch' from ${approverDisplay.name}. Once confirmed via the mail link, Step 3 (Purchase Booking) will unlock automatically.`}
                        </p>
                      </div>
                    </div>
                  </div>
                )}

                {/* 1. PURCHASE BOOKING SECTION (Priority for User 3) */}
                {shouldShowPBUpload && (
                  <div className="space-y-6">
                    {/* 🚀 READ-ONLY QC SUMMARY (Fallback for Purchase Booking if QC manager is not already visible) */}
                    {!shouldShowQCManager && qcBatchesForSummary.length > 0 && (
                      <div className="bg-emerald-50/70 dark:bg-emerald-950/40 p-5 rounded-2xl border-2 border-emerald-200 dark:border-emerald-800 shadow-sm space-y-4">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-emerald-200/80 dark:border-emerald-800 pb-3">
                          <div className="flex items-center gap-2">
                            <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                            <div>
                              <h4 className="font-bold text-emerald-950 dark:text-emerald-100 uppercase tracking-tight text-sm">
                                Quality Control Inspection Summary
                              </h4>
                              <p className="text-[10px] text-emerald-700 dark:text-emerald-300 font-medium">
                                Verified inspection batches before Purchase Booking
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-black text-xs text-emerald-900 bg-emerald-100 dark:bg-emerald-900/60 dark:text-emerald-200 px-3 py-1 rounded-full border border-emerald-300">
                              Passed: {qcBatchesForSummary.reduce((acc, b) => acc + (b.items?.reduce((s: number, i: any) => s + (Number(i.passed) || 0), 0) || 0), 0)} Units
                            </span>
                            <span className="font-black text-xs text-red-900 bg-red-100 dark:bg-red-900/60 dark:text-red-200 px-3 py-1 rounded-full border border-red-300">
                              Failed: {qcBatchesForSummary.reduce((acc, b) => acc + (b.items?.reduce((s: number, i: any) => s + (Number(i.failed) || 0), 0) || 0), 0)} Units
                            </span>
                          </div>
                        </div>

                        {/* Batch-by-Batch Inspection Breakdown */}
                        <div className="space-y-3">
                          {qcBatchesForSummary.map((batch: any) => (
                            <div key={batch.id} className="bg-white dark:bg-slate-900 rounded-xl border border-emerald-100 dark:border-emerald-900/50 p-4 shadow-xs space-y-3">
                              <div className="flex items-center justify-between text-xs font-semibold flex-wrap gap-2">
                                <div className="flex items-center gap-2">
                                  <span className="font-black text-slate-900 dark:text-slate-100 uppercase tracking-wider text-sm">{batch.batch_no}</span>
                                  <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold uppercase ${batch.status === "completed" ? "bg-emerald-100 text-emerald-800 border border-emerald-200" : "bg-amber-100 text-amber-800 border border-amber-200"}`}>
                                    {batch.status === "completed" ? "Completed" : "In Progress"}
                                  </span>
                                </div>
                                <div className="flex items-center gap-2 text-[11px]">
                                  <span className="text-slate-500">Inspector: {batch.created_by_name || "QC Team"}</span>
                                  {batch.is_received_by_owner ? (
                                    <span className="text-[10px] bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full font-bold">✓ Owner Confirmed</span>
                                  ) : (
                                    <span className="text-[10px] bg-amber-100 text-amber-800 px-2 py-0.5 rounded-full font-bold">🕒 Awaiting Owner Confirmation</span>
                                  )}
                                </div>
                              </div>

                              <div className="overflow-x-auto">
                                <table className="w-full text-xs">
                                  <thead>
                                    <tr className="border-b border-slate-100 dark:border-slate-800 text-[10px] font-black uppercase text-slate-400">
                                      <th className="text-left py-2 font-bold">SKU</th>
                                      <th className="text-left py-2 font-bold">Product</th>
                                      <th className="text-right py-2 font-bold">Checked Qty</th>
                                      <th className="text-right py-2 font-bold text-emerald-600">Passed</th>
                                      <th className="text-right py-2 font-bold text-red-500">Failed</th>
                                      <th className="text-center py-2 font-bold text-indigo-600">Adj Key</th>
                                      <th className="text-left py-2 pl-4 font-bold">Remarks</th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {batch.items?.map((item: any) => (
                                      <tr key={item.id} className="border-b border-slate-50 dark:border-slate-800/60 hover:bg-slate-50/50">
                                        <td className="py-2.5 font-mono font-bold text-blue-600 dark:text-blue-400">{item.sku_code}</td>
                                        <td className="py-2.5 text-slate-700 dark:text-slate-300 max-w-[200px] truncate">{item.product_name}</td>
                                        <td className="py-2.5 text-right font-bold text-slate-800 dark:text-slate-200">{item.qc_qty}</td>
                                        <td className="py-2.5 text-right font-black text-emerald-600 dark:text-emerald-400">{item.passed}</td>
                                        <td className="py-2.5 text-right font-black text-red-600 dark:text-red-400">{item.failed}</td>
                                        <td className="py-2.5 text-center font-mono font-bold text-indigo-700 dark:text-indigo-400">{item.vinculum_adj_key || "—"}</td>
                                        <td className="py-2.5 pl-4 text-slate-500 italic text-[11px]">{item.remarks || "—"}</td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* --- PURCHASE BOOKING BLOCK --- */}
                    <div className="bg-blue-50 dark:bg-blue-950/40 p-5 rounded-2xl border-2 border-blue-200 dark:border-blue-800 shadow-sm">
                      <div className="flex justify-between items-center mb-4">
                        <div className="flex items-center gap-2">
                          <div className="h-2 w-2 rounded-full bg-blue-500 animate-pulse" />
                          <h4 className="font-bold text-blue-900 dark:text-blue-200 uppercase tracking-tight">
                            Step 3: Purchase Booking Required
                          </h4>
                        </div>
                        <button
                          type="button"
                          onClick={() => setShowPbUI(false)}
                          className="flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-blue-700 hover:text-blue-900 bg-blue-100/70 hover:bg-blue-200/80 dark:bg-blue-900/40 dark:text-blue-300 dark:hover:bg-blue-900/70 rounded-full transition-colors border border-blue-300 dark:border-blue-700 shadow-xs"
                          title="Close Purchase Booking section"
                        >
                          <X className="w-4 h-4" />
                          <span>Close Section</span>
                        </button>
                      </div>

                      <div className="bg-white dark:bg-black/20 p-3 rounded-lg mb-4 border border-blue-100">
                        <p className="text-xs text-blue-700 dark:text-blue-300 font-medium">
                          Target File:{" "}
                          <span className="font-bold">
                            {targetInvoiceForPB?.file_name}
                          </span>
                        </p>
                      </div>

                      <PurchaseBookingComponent
                        invoiceData={targetInvoiceForPB}
                        onPBSubmitSuccess={handlePbSucess}
                        onClose={() => setShowPbUI(false)}
                      />
                    </div>
                  </div>
                )}

                {/* 2. GRN UPLOAD SECTION (Priority for User 2) */}
                {shouldShowGrnUpload && (
                  <div className="bg-yellow-50 dark:bg-yellow-950/40 p-5 rounded-2xl border-2 border-yellow-200 dark:border-yellow-800 shadow-sm">
                    <div className="flex justify-between items-center mb-4">
                      <div className="flex items-center gap-2">
                        <div className="h-2 w-2 rounded-full bg-yellow-500 animate-pulse" />
                        <h4 className="font-bold text-yellow-900 dark:text-yellow-200 uppercase tracking-tight">
                          Step 2: GRN Entry Required
                        </h4>
                      </div>
                      <button
                        onClick={() => setShowGrnUI(false)}
                        className="p-1 hover:bg-yellow-100 dark:hover:bg-yellow-900 rounded-full transition-colors"
                        title="Close GRN section"
                      >
                        <X className="w-5 h-5 text-yellow-600" />
                      </button>
                    </div>

                    <div className="bg-white dark:bg-black/20 p-3 rounded-lg mb-4 border border-yellow-100 dark:border-yellow-900">
                      <p className="text-xs text-yellow-700 dark:text-yellow-300 font-medium">
                        Target File:{" "}
                        <span className="font-bold">
                          {targetInvoiceForGrn?.file_name}
                        </span>
                      </p>
                    </div>

                    <GrnUploadComponent
                      gateEntryData={entry}
                      invoiceData={targetInvoiceForGrn}
                      onGrnSubmitSuccess={(data) => handleGrnSuccess(data)}
                    />
                  </div>
                )}
              </div>

              {/* 📘 Re-open Banner if Purchase Booking was closed */}
              {!showPbUI && targetInvoiceForPB && isQcValidForBooking && !isLocked && (
                <div className="mb-4 p-3.5 bg-blue-50/90 dark:bg-blue-950/40 border-2 border-blue-200 dark:border-blue-800 rounded-2xl flex items-center justify-between gap-3 shadow-xs">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="h-2.5 w-2.5 rounded-full bg-blue-500 animate-pulse shrink-0" />
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-blue-900 dark:text-blue-200 uppercase tracking-tight">
                        Step 3: Purchase Booking Required (Section Closed)
                      </p>
                      <p className="text-[11px] text-blue-700 dark:text-blue-300 truncate">
                        Target Invoice: <span className="font-semibold">{targetInvoiceForPB?.file_name}</span>
                      </p>
                    </div>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => setShowPbUI(true)}
                    className="shrink-0 h-8 px-3 text-xs bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg shadow-xs"
                  >
                    Open Purchase Booking
                  </Button>
                </div>
              )}

              {/* 🟡 Re-open Banner if GRN Entry was closed */}
              {!showGrnUI && targetInvoiceForGrn && !isLocked && (
                <div className="mb-4 p-3.5 bg-yellow-50/90 dark:bg-yellow-950/40 border-2 border-yellow-200 dark:border-yellow-800 rounded-2xl flex items-center justify-between gap-3 shadow-xs">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="h-2.5 w-2.5 rounded-full bg-yellow-500 animate-pulse shrink-0" />
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-yellow-900 dark:text-yellow-200 uppercase tracking-tight">
                        Step 2: GRN Entry Required (Section Closed)
                      </p>
                      <p className="text-[11px] text-yellow-700 dark:text-yellow-300 truncate">
                        Target Invoice: <span className="font-semibold">{targetInvoiceForGrn?.file_name}</span>
                      </p>
                    </div>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => setShowGrnUI(true)}
                    className="shrink-0 h-8 px-3 text-xs bg-yellow-600 hover:bg-yellow-700 text-white font-semibold rounded-lg shadow-xs"
                  >
                    Open GRN Entry
                  </Button>
                </div>
              )}

              {/* --- INVOICE LIST SECTION --- */}
              {/* We show this only if we aren't "forced" into an upload UI,
            or you can show it always below the upload boxes for clarity */}
              {(!shouldShowGrnUpload && !shouldShowPBUpload) ||
              !showGrnUI ||
              !showPbUI ? (
                <div className="pt-2">
                  <h4 className="text-sm font-semibold mb-3 text-gray-500 uppercase tracking-wider">
                    Associated Documents
                  </h4>
                  <InvoiceManagementSection
                    newlyUploaded={newlyUploaded}
                    previouslyUploaded={previouslyUploaded}
                    isLocked={isLocked}
                    deleteLoading={deleteLoading}
                    handleDeleteInvoice={handleDeleteInvoice}
                    setIsInvoiceDialogOpen={setIsInvoiceDialogOpen}
                    handleInvoiceUpload={handleInvoiceUpload}
                    isInvoiceDialogOpen={isInvoiceDialogOpen}
                    gateEntryId={entry?.id}
                    gateEntryNo={entry?.gate_entry_no}
                    invoiceData={invoiceData}
                    poNumber={form.po_number}
                    logisticDetails={poLogisticDetails}
                  />
                </div>
              ) : null}
            </>
          ) : (
            /* --- INITIAL UPLOAD STATE (Before Verification) --- */
            <div className="space-y-4">
              <div className="p-4 bg-orange-50 dark:bg-orange-950/20 border border-orange-200 dark:border-orange-900 rounded-xl">
                <p className="text-sm text-orange-800 dark:text-orange-300 font-medium">
                  Please upload the invoice/challan and verify the entry to proceed
                  with GRN.
                </p>
              </div>
              <InvoiceManagementSection
                newlyUploaded={newlyUploaded}
                previouslyUploaded={previouslyUploaded}
                isLocked={isLocked}
                deleteLoading={deleteLoading}
                handleDeleteInvoice={handleDeleteInvoice}
                setIsInvoiceDialogOpen={setIsInvoiceDialogOpen}
                handleInvoiceUpload={handleInvoiceUpload}
                isInvoiceDialogOpen={isInvoiceDialogOpen}
                gateEntryId={entry?.id}
                gateEntryNo={entry?.gate_entry_no}
                invoiceData={invoiceData}
                poNumber={form.po_number}
                logisticDetails={poLogisticDetails}
              />
            </div>
          )}
        </section>
      )}
      {/* PHYSICAL VERIFICATION WORKFLOW */}
      {(showVerificationAction || isAlreadyVerified) && !isJobWorkOut && (
        <div
          className={`mt-6 p-5 rounded-2xl border-2 transition-all ${
            isAlreadyVerified
              ? "bg-green-50 border-green-500 dark:bg-green-900/30"
              : "bg-orange-50 border-orange-500 dark:bg-orange-900/30"
          }`}
        >
          {isAlreadyVerified ? (
            <div className="flex items-center gap-3 text-green-700 dark:text-green-300 font-semibold">
              ✅ Invoice Already Verified
            </div>
          ) : (
            <div className="space-y-5">

              {/* ─── 🔴 DUPLICATE BILL NO BANNER ─── */}
              {duplicateBillInfo && (
                <div className="rounded-xl border-2 border-red-500 bg-red-50 dark:bg-red-950/40 p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2 text-red-700 dark:text-red-300 font-bold text-sm">
                      <span className="text-lg">⚠️</span>
                      Duplicate Bill No Detected for this Vendor!
                    </div>
                    {canEditBillNo && !isEditingBillNo && (
                      <Button
                        size="sm"
                        onClick={() => {
                          setEditBillNoValue(currentBillNo || entry?.bill_no || "");
                          setIsEditingBillNo(true);
                        }}
                        className="h-7 px-2.5 text-xs bg-red-600 hover:bg-red-700 text-white shadow-sm flex items-center gap-1 font-medium"
                      >
                        <Edit className="w-3.5 h-3.5" />
                        Edit Bill No
                      </Button>
                    )}
                  </div>
                  <p className="text-xs text-red-600 dark:text-red-400 leading-relaxed">
                    Bill No <span className="font-bold">"{currentBillNo || entry?.bill_no}"</span> for vendor{" "}
                    <span className="font-bold">"{duplicateBillInfo.duplicate_gate_entry.vendor_name}"</span>{" "}
                    is already linked to another gate entry. Please verify with accounts or edit the bill number below.
                  </p>
                  <div className="mt-2 rounded-lg bg-white dark:bg-red-900/30 border border-red-200 dark:border-red-700 p-3 text-xs space-y-1.5">
                    <div className="flex justify-between items-center">
                      <span className="text-gray-500 dark:text-gray-400">Existing Gate Entry</span>
                      <span className="font-bold text-red-700 dark:text-red-300 bg-red-100 dark:bg-red-900/50 px-2 py-0.5 rounded">
                        {duplicateBillInfo.duplicate_gate_entry.gate_entry_no}
                      </span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-gray-500 dark:text-gray-400">Bill No</span>
                      <span className="font-semibold">{duplicateBillInfo.duplicate_gate_entry.bill_no}</span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-gray-500 dark:text-gray-400">Vendor</span>
                      <span className="font-semibold">{duplicateBillInfo.duplicate_gate_entry.vendor_name}</span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-gray-500 dark:text-gray-400">PO Number</span>
                      <span className="font-semibold">{duplicateBillInfo.duplicate_gate_entry.po_number || "—"}</span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-gray-500 dark:text-gray-400">Status</span>
                      <span className="font-semibold capitalize">{duplicateBillInfo.duplicate_gate_entry.status}</span>
                    </div>
                  </div>

                  {/* Inline Edit Bill No Form in duplicate banner */}
                  {isEditingBillNo && canEditBillNo && (
                    <div className="mt-3 p-3 rounded-lg border-2 border-red-400 bg-white dark:bg-zinc-900 space-y-2">
                      <div className="flex items-center justify-between text-xs font-semibold text-red-900 dark:text-red-200">
                        <span className="flex items-center gap-1">
                          <Edit className="w-3.5 h-3.5 text-red-600" />
                          Fix Bill Number (Abhishek, Veerendra, Bhavin, Dev)
                        </span>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-5 w-5 text-gray-400 hover:text-gray-600"
                          onClick={() => setIsEditingBillNo(false)}
                        >
                          <X className="w-3 h-3" />
                        </Button>
                      </div>

                      <div className="flex items-center gap-2">
                        <Input
                          value={editBillNoValue}
                          onChange={(e) => setEditBillNoValue(e.target.value)}
                          placeholder="Enter Correct Bill Number"
                          className="h-8 text-xs bg-white dark:bg-zinc-900 border-red-300 dark:border-red-700"
                        />
                        <Button
                          size="sm"
                          onClick={handleSaveBillNo}
                          disabled={savingBillNo || !editBillNoValue.trim()}
                          className="h-8 px-3 text-xs bg-red-600 hover:bg-red-700 text-white shrink-0 font-medium"
                        >
                          {savingBillNo ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            "💾 Save Bill No"
                          )}
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setIsEditingBillNo(false)}
                          disabled={savingBillNo}
                          className="h-8 px-2 text-xs shrink-0"
                        >
                          Cancel
                        </Button>
                      </div>

                      {checkingEditBillDup && (
                        <div className="text-[10px] text-muted-foreground flex items-center gap-1">
                          <Loader2 className="w-2.5 h-2.5 animate-spin" />
                          Checking if bill number is duplicate...
                        </div>
                      )}

                      {editBillDuplicateInfo && (
                        <div className="text-[11px] text-red-600 dark:text-red-400 font-medium flex items-center gap-1">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            Still duplicate: Bill No "{editBillNoValue}" is used in Gate Entry #{editBillDuplicateInfo.gate_entry_no}.
                          </span>
                        </div>
                      )}
                      {!editBillDuplicateInfo && editBillNoValue.trim() && editBillNoValue.trim().toLowerCase() !== (currentBillNo || "").trim().toLowerCase() && !checkingEditBillDup && (
                        <div className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          <span>Bill No "{editBillNoValue.trim()}" is unique and available.</span>
                        </div>
                      )}
                    </div>
                  )}

                  <p className="text-[11px] text-red-500 dark:text-red-400 font-medium italic">
                    If this is intentional (e.g. partial delivery), you may still submit after confirming.
                  </p>
                </div>
              )}

              {/* ─── 📋 INVOICE VERIFICATION CHECKLIST ─── */}
              <div className="rounded-xl border border-orange-200 dark:border-orange-800 bg-white dark:bg-black/40 overflow-hidden">
                <div className="px-4 py-3 bg-orange-100 dark:bg-orange-900/40 border-b border-orange-200 dark:border-orange-800 flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-orange-700 dark:text-orange-400 flex-shrink-0" />
                  <span className="text-sm font-bold text-orange-900 dark:text-orange-200 uppercase tracking-wide">
                    Invoice Verification Checklist
                  </span>
                </div>
                <div className="divide-y divide-orange-100 dark:divide-orange-900/30">
                  {[
                    {
                      icon: duplicateBillInfo ? "⚠️" : "1️⃣",
                      label: duplicateBillInfo
                        ? `Invoice number is DUPLICATE (Found in GE #${duplicateBillInfo.duplicate_gate_entry.gate_entry_no})`
                        : "Invoice number is not duplicate",
                      desc: duplicateBillInfo
                        ? `Gate Entry #${duplicateBillInfo.duplicate_gate_entry.gate_entry_no} already has bill no "${currentBillNo || entry?.bill_no}" for vendor "${duplicateBillInfo.duplicate_gate_entry.vendor_name}". Please check before accepting.`
                        : selectedVendor && (currentBillNo || entry?.bill_no)
                        ? `Verified: Bill No "${currentBillNo || entry?.bill_no}" has not been used before by vendor "${selectedVendor}".`
                        : "Verify this bill no hasn't been entered before for this vendor",
                      highlight: Boolean(duplicateBillInfo),
                    },
                    {
                      icon: "2️⃣",
                      label: "Amount calculation is correct",
                      desc: "Total amount matches line items + taxes + other charges",
                      highlight: false,
                    },
                    {
                      icon: "3️⃣",
                      label: "GST calculation is correct",
                      desc: "CGST + SGST / IGST rates match and totals are accurate",
                      highlight: false,
                    },
                    {
                      icon: "4️⃣",
                      label: "Invoice is clearly mentioned",
                      desc: 'The word "Invoice" / "Tax Invoice" is printed on the document',
                      highlight: false,
                    },
                    {
                      icon: "5️⃣",
                      label: "Taxable invoice format confirmed",
                      desc: "Registered vendors must issue a proper Tax Invoice with GSTIN",
                      highlight: false,
                    },
                    {
                      icon: "6️⃣",
                      label: "Authorised signature present",
                      desc: "Invoice is signed / stamped by an authorised person",
                      highlight: false,
                    },
                    {
                      icon: "7️⃣",
                      label: "Invoice is in proper format",
                      desc: "Format is valid — e.g. unregistered vendors cannot show tax on invoice",
                      highlight: false,
                    },
                    {
                      icon: "8️⃣",
                      label: "Unregistered vendor — no tax charged",
                      desc: 'If vendor is unregistered, they CANNOT charge tax or use the word "Tax" anywhere on the invoice',
                      highlight: true,
                    },
                    {
                      icon: "9️⃣",
                      label: "Supporting documents attached",
                      desc: "Mandatory supporting docs (e-way bill, delivery challan, etc.) are present for all parcels",
                      highlight: false,
                    },
                  ].map((item, idx) => (
                    <div
                      key={idx}
                      className={`flex items-start gap-3 px-4 py-3 ${
                        item.highlight
                          ? "bg-red-50 dark:bg-red-950/30"
                          : idx % 2 === 0
                          ? "bg-white dark:bg-black/20"
                          : "bg-orange-50/40 dark:bg-orange-950/10"
                      }`}
                    >
                      <span className="text-base mt-0.5 flex-shrink-0">{item.icon}</span>
                      <div>
                        <p className={`text-xs font-semibold ${
                          item.highlight
                            ? "text-red-700 dark:text-red-400"
                            : "text-gray-800 dark:text-gray-200"
                        }`}>
                          {item.label}
                        </p>
                        <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5 leading-relaxed">
                          {item.desc}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* 1. Physical Invoice Checkbox */}
              <div className="flex items-center gap-4 p-4 rounded-xl bg-white dark:bg-black/40 border border-orange-300">
                <Checkbox
                  id="physical-check"
                  checked={isPhysicalVerified}
                  onCheckedChange={(checked) =>
                    setIsPhysicalVerified(checked as boolean)
                  }
                  className="h-6 w-6 border-2 border-orange-600 data-[state=checked]:bg-orange-600 data-[state=checked]:text-white"
                />
                <label
                  htmlFor="physical-check"
                  className="text-sm font-bold text-orange-900 dark:text-orange-200 cursor-pointer uppercase"
                >
                  Physical Invoice Received &amp; All Checklist Points Verified
                </label>
              </div>

              {/* 2. Routing Configuration: Job Work Flow vs Standard GRN Flow */}
              {processType === "job_work" ? (
                <div className="space-y-3 p-4 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <div className="flex items-center gap-2">
                      <Boxes className="h-4 w-4 text-indigo-600" />
                      <span className="text-xs font-bold text-indigo-950 dark:text-indigo-200 uppercase tracking-wide">
                        Job Work Routing &amp; Material Classification
                      </span>
                    </div>
                    <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300">
                      Default: Job Work FG &bull; Direct to QC Tab
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    {/* Material Type Selection */}
                    <div className="space-y-1">
                      <Label className="text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase">
                        Material Type
                      </Label>
                      <Select
                        value={materialType}
                        onValueChange={(val) => setMaterialType(val)}
                      >
                        <SelectTrigger className="h-10 bg-white dark:bg-black/40 text-xs font-semibold">
                          <SelectValue placeholder="Select Material Type" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="3: Job Work FG">3: Job Work FG (Vinculum Stock)</SelectItem>
                          <SelectItem value="4: Job Work SFG">4: Job Work SFG (Production Floor)</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    {/* QC Required Toggle */}
                    <div className="flex items-center justify-between p-2.5 rounded-lg bg-white dark:bg-black/40 border border-slate-200 dark:border-slate-700">
                      <div className="space-y-0.5">
                        <Label htmlFor="jw-qc-check" className="text-xs font-bold text-slate-800 dark:text-slate-200 cursor-pointer">
                          QC Required?
                        </Label>
                        <p className="text-[10px] text-slate-500">
                          {isQcRequired ? "Direct to QC Pending Tab" : "Bypass QC directly to PB"}
                        </p>
                      </div>
                      <Checkbox
                        id="jw-qc-check"
                        checked={isQcRequired}
                        onCheckedChange={(checked) => setIsQcRequired(checked as boolean)}
                        className="h-5 w-5 border-2 border-indigo-600 data-[state=checked]:bg-indigo-600 data-[state=checked]:text-white"
                      />
                    </div>
                  </div>

                  <p className="text-[11px] text-indigo-700 dark:text-indigo-300 flex items-center gap-1.5 pt-1">
                    <Mail className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      Notification email will be sent to <b>Preksha Ma'am, Bhuvi, Utsav &amp; inv.ahmd@hairdramacompany.com</b>.
                    </span>
                  </p>
                </div>
              ) : (
                <div className="flex items-start gap-4 p-4 rounded-xl bg-white dark:bg-black/40 border border-gray-300">
                  <Checkbox
                    id="grn-required-check"
                    checked={isGrnRequired}
                    onCheckedChange={(checked) =>
                      setIsGrnRequired(checked as boolean)
                    }
                    className="h-6 w-6 border-2 border-gray-600 data-[state=checked]:bg-gray-800 data-[state=checked]:text-white"
                  />
                  <div className="space-y-1">
                    <label
                      htmlFor="grn-required-check"
                      className="text-sm font-bold text-gray-900 dark:text-gray-200 cursor-pointer uppercase"
                    >
                      GRN Required?
                    </label>
                    <p className="text-xs text-gray-600 dark:text-gray-400">
                      {isGrnRequired
                        ? "Entry will move to GRN Pending flow"
                        : "GRN will be skipped"}
                    </p>
                  </div>
                </div>
              )}

              {/* 4. Action Button */}
              <Button
                size="sm"
                className="w-full h-11 bg-orange-600 hover:bg-orange-700 text-white font-bold tracking-wide"
                disabled={!isPhysicalVerified || submitLoading}
                onClick={submitProcess}
              >
                {submitLoading ? (
                  <Loader2 className="animate-spin h-5 w-5" />
                ) : (
                  "VERIFY & COMPLETE ENTRY"
                )}
              </Button>
            </div>
          )}
        </div>
      )}
      {/* SUBMIT / UPDATE / UNLOCK BUTTONS (Modified based on new invoice check) */}
      {isLocked ? (
        <div className="flex justify-center">
          <Button
            variant="outline"
            onClick={() => setIsLocked(false)}
            className="w-full sm:w-auto"
          >
            <LockOpen className="w-4 h-4 mr-2" />
            Change Process Details
          </Button>
        </div>
      ) : (
        <Button
          className="w-full"
          onClick={submitProcess}
          disabled={
            !processType ||
            submitLoading ||
            (form.po_number &&
              !isJobWorkOut &&
              newlyUploaded.length + previouslyUploaded.length === 0)
          }
        >
          {submitLoading ? (
            <Loader2 className="animate-spin w-4 h-4 mr-2" />
          ) : (
            "Submit Process"
          )}
        </Button>
      )}
    </div>
  );
}
