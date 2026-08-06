"use client";

import { useEffect, useState, useMemo } from "react";
import { useParams, useRouter } from "next/navigation";
import { PurchaseListService, ProductsService } from "@/middleware";
import useStore from "@/stores/authStore";
import { withAuth } from "@/components/auth/withAuth";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Combobox } from "@/components/ui/combobox";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Checkbox } from "@/components/ui/checkbox";
import { OptimizedCombobox } from "@/components/ui/optimized-combobox";
import { useProcurementDropdownStore } from "@/stores/dropdownStore";
import { MRTypeService } from "@/middleware/services/procurement/MRTypeService";
import { MRDepartmentService } from "@/middleware/services/procurement/MRDepartmentService";
import { MRReasonService } from "@/middleware/services/procurement/MRReasonService";
import { MRLocationService } from "@/middleware/services/procurement/MRLocationService";
import { fetchIfEmpty } from "@/middleware/functions/fetchIfEmpty";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Loader2,
  ArrowLeft,
  CheckCircle,
  Share2,
  Calendar,
  Building,
  MapPin,
  Tag,
  ShoppingBag,
  ExternalLink,
  ShoppingBasket,
  Search,
  Pencil,
  Save,
  X,
  Plus,
  Trash2,
  FileCheck2,
  Clock,
  ChevronRight,
  ListRestart,
  CheckCircle2,
  GitBranch,
  AlertTriangle,
} from "lucide-react";
import { PurchaseListLifecycleTab } from "@/components/PurchaseListLifecycleTab";
import { PurchaseListSLATab } from "@/components/PurchaseListSLATab";
import { toast } from "sonner";
import { formatCustomDate, formatDateOnly } from "@/lib/utils";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";

function PurchaseListDetailPage() {
  const { id } = useParams();
  const router = useRouter();
  const purchaseListId = Number(id);
  const [list, setList] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isApproving, setIsApproving] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isFetchingDropdowns, setIsFetchingDropdowns] = useState(false);
  const [selectedImage, setSelectedImage] = useState<string | null>(null);

  // Review Stage State
  const [transactions, setTransactions] = useState<any[]>([]);
  const [isFetchingTransactions, setIsFetchingTransactions] = useState(false);
  const [isCompleting, setIsCompleting] = useState(false);
  const [selectedTransactions, setSelectedTransactions] = useState<number[]>([]);

  const handleCompleteList = async () => {
    if (!id) return;
    setIsCompleting(true);
    try {
      await PurchaseListService.completeList(Number(id));
      toast.success("Purchase List completed successfully!");
      await fetchDetails(); // Refresh list status
    } catch (error: any) {
      toast.error(error?.body?.message || "Failed to complete list.");
    } finally {
      setIsCompleting(false);
    }
  };
  const [reviewFilter, setReviewFilter] = useState("all");
  const [isRaisingPR, setIsRaisingPR] = useState(false);
  const [extendDeadlineDate, setExtendDeadlineDate] = useState("");
  const [isExtendingDeadline, setIsExtendingDeadline] = useState(false);
  const [isDeadlinePopoverOpen, setIsDeadlinePopoverOpen] = useState(false);
  const [editingTransaction, setEditingTransaction] = useState<any | null>(null);
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  const userRole = useStore((state) => state.user?.role);

  // Edit State
  const [isEditing, setIsEditing] = useState(false);
  const [editItems, setEditItems] = useState<any[]>([]);
  const [editMetadata, setEditMetadata] = useState({
    type: "",
    department: "",
    reason: "",
    location: "",
    title: "",
    deadline: "",
    remarks: "",
  });
  const [searchQuery, setSearchQuery] = useState("");
  const userId = useStore((state) => state.user?.id);
  const canApprove = [11, 203].includes(userId || 0);

  const {
    globalMRType,
    globalMRDepartment,
    globalMRReason,
    globalMRLocation,
    globalSkus,
    setDropdowns,
  } = useProcurementDropdownStore();

  const [globalVendors, setGlobalVendors] = useState<any[]>([]);
  const [vendorUoms, setVendorUoms] = useState<string[]>([]);

  const skuOptions = useMemo(
    () => globalSkus.map((s) => ({ label: `${s.sku} - ${s.name}`, value: s.sku })),
    [globalSkus],
  );

  const fetchDetails = async () => {
    try {
      const data = await PurchaseListService.getListDetails(Number(id));
      setList(data);
    } catch (error) {
      toast.error("Failed to fetch list details");
      router.push("/procurement/purchase-list");
    } finally {
      setIsLoading(false);
    }
  };

  const fetchTransactions = async () => {
    setIsFetchingTransactions(true);
    try {
      const data = await PurchaseListService.getTransactions(purchaseListId);
      setTransactions(data);
    } catch (error) {
      // It's okay if not all fetch perfectly
    } finally {
      setIsFetchingTransactions(false);
    }
  };

  const handleExtendDeadline = async () => {
    if (!extendDeadlineDate) return;
    setIsExtendingDeadline(true);
    try {
      await PurchaseListService.extendDeadline(purchaseListId, extendDeadlineDate);
      toast.success("Deadline extended successfully!");
      setIsDeadlinePopoverOpen(false);
      await fetchDetails();
    } catch (error: any) {
      toast.error(error?.body?.message || "Failed to extend deadline.");
    } finally {
      setIsExtendingDeadline(false);
    }
  };

  // Wait to fetch both initially
  useEffect(() => {
    fetchDetails();
    fetchTransactions();
    PurchaseListService.getVendors()
      .then(setGlobalVendors)
      .catch(() => {});
    PurchaseListService.getVendorUoms()
      .then(setVendorUoms)
      .catch(() => {});
  }, [id]);

  const skuToImage = useMemo(() => {
    const map: Record<string, string> = {};
    globalSkus.forEach((s) => {
      if (s.image_url) map[s.sku] = s.image_url;
    });
    return map;
  }, [globalSkus]);

  const skuMap = useMemo(() => {
    const map: Record<string, any> = {};
    globalSkus.forEach((s) => {
      map[s.sku] = s;
    });
    return map;
  }, [globalSkus]);

  const fetchDropdowns = async () => {
    setIsFetchingDropdowns(true);
    try {
      const [types, depts, reasons, locs, skus] = await Promise.all([
        fetchIfEmpty(globalMRType, MRTypeService.getAllMRTypes),
        fetchIfEmpty(globalMRDepartment, MRDepartmentService.getAllMRDepartments),
        fetchIfEmpty(globalMRReason, MRReasonService.getAllMRReasons),
        fetchIfEmpty(globalMRLocation, MRLocationService.getAllMRLocations),
        fetchIfEmpty(globalSkus, ProductsService.getAllProducts),
      ]);

      setDropdowns({
        globalMRType: types,
        globalMRDepartment: depts,
        globalMRReason: reasons,
        globalMRLocation: locs,
        globalSkus: skus,
      });
    } catch (error) {
      toast.error("Failed to load dropdown data");
    } finally {
      setIsFetchingDropdowns(false);
    }
  };

  const filteredViewItems = useMemo(() => {
    if (!list?.items) return [];
    if (!searchQuery.trim()) return list.items;
    const query = searchQuery.toLowerCase();
    return list.items.filter(
      (item: any) =>
        (item.sku || "").toLowerCase().includes(query) ||
        (item.product_name || "").toLowerCase().includes(query),
    );
  }, [list?.items, searchQuery]);

  const filteredEditItems = useMemo(() => {
    if (!isEditing) return [];

    // Always include originalIndex so that handlers work correctly
    const indexedItems = editItems.map((item, originalIndex) => ({
      ...item,
      originalIndex,
    }));

    if (!searchQuery.trim()) return indexedItems;

    const query = searchQuery.toLowerCase();
    return indexedItems.filter((item: any) => {
      const productName = globalSkus.find((s) => s.sku === item.sku)?.name || "";
      return (
        (item.sku || "").toLowerCase().includes(query) ||
        productName.toLowerCase().includes(query)
      );
    });
  }, [editItems, searchQuery, isEditing, globalSkus]);

  const duplicateSkus = useMemo(() => {
    if (!isEditing) return new Set();
    const seen = new Set();
    const duplicates = new Set();
    editItems.forEach((item) => {
      if (item.sku && seen.has(item.sku)) duplicates.add(item.sku);
      seen.add(item.sku);
    });
    return duplicates;
  }, [editItems, isEditing]);

  const startEditing = async () => {
    await fetchDropdowns();
    setEditMetadata({
      type: list.type_name,
      department: list.department_name,
      reason: list.reason_name,
      location: list.location_name,
      title: list.title || "",
      deadline: list.deadline || "",
      remarks: list.remarks || "",
    });
    setEditItems(
      list.items.map((item: any) => ({
        sku: item.sku,
        qty: item.requested_qty,
        uom: item.uom,
      })),
    );
    setIsEditing(true);
  };

  const cancelEditing = () => {
    setIsEditing(false);
  };

  const handleSave = async () => {
    if (editItems.length === 0) {
      toast.error("List must have at least one item");
      return;
    }
    if (editItems.some((i: any) => !i.sku || i.qty <= 0)) {
      toast.error("All items must have a valid SKU and quantity");
      return;
    }

    const uniqueSkus = new Set(editItems.map((i: any) => i.sku).filter(Boolean));
    if (uniqueSkus.size !== editItems.filter((i: any) => i.sku).length) {
      toast.error("Duplicate SKUs are not allowed in the same list");
      return;
    }

    setIsSaving(true);
    try {
      await PurchaseListService.updateList(purchaseListId, {
        ...editMetadata,
        items: editItems.map((i) => ({ sku: i.sku, qty: Number(i.qty) })),
      });
      toast.success("List updated successfully");
      setIsEditing(false);
      await fetchDetails();
    } catch (error) {
      toast.error("Failed to update list");
    } finally {
      setIsSaving(false);
    }
  };

  const handleAddItem = () => {
    setEditItems([...editItems, { sku: "", qty: 1, uom: "" }]);
  };

  const handleRemoveItem = (index: number) => {
    if (editItems.length === 1) return;
    const newItems = [...editItems];
    newItems.splice(index, 1);
    setEditItems(newItems);
  };

  const handleItemChange = (index: number, field: string, value: any) => {
    const newItems = [...editItems];
    newItems[index][field] = value;

    if (field === "sku") {
      const product = skuMap[value];
      newItems[index].uom = product?.unit_of_measure || "N/A";
    }

    setEditItems(newItems);
  };

  const handleApprove = async () => {
    setIsApproving(true);
    try {
      await PurchaseListService.approveList(Number(id));
      toast.success("List approved successfully");
      fetchDetails();
    } catch (error) {
      toast.error("Failed to approve list");
    } finally {
      setIsApproving(false);
    }
  };

  const handleGoShopping = async () => {
    const toastId = toast.loading("Opening shopping view...");
    try {
      const res = await PurchaseListService.generateToken(Number(id));
      router.push(`/shop/${res.token}`);
      toast.dismiss(toastId);
    } catch (error) {
      toast.error("Failed to access shopping view", { id: toastId });
    }
  };

  const handleShare = async () => {
    try {
      const res = await PurchaseListService.generateToken(Number(id));
      const shareUrl = `${window.location.origin}/shop/${res.token}`;
      await navigator.clipboard.writeText(shareUrl);
      toast.success("Shopping link copied to clipboard!");
    } catch (error) {
      toast.error("Failed to generate sharing link");
    }
  };

  const toggleTransaction = (transactionId: number) => {
    setSelectedTransactions((prev) => {
      const isSelected = prev.includes(transactionId);
      if (isSelected) {
        return prev.filter((id) => id !== transactionId);
      } else {
        const txn = transactions.find((t) => t.id === transactionId);
        if (!txn) return prev;

        // Auto-select all REVIEWED & registered transactions from the same vendor
        const sameVendorTxns = transactions
          .filter(
            (t) =>
              t.vendor_id === txn.vendor_id &&
              t.status === "REVIEWED" &&
              !t.is_provisional_vendor,
          )
          .map((t) => t.id);

        return Array.from(new Set([...prev, transactionId, ...sameVendorTxns]));
      }
    });
  };

  const handleRaisePR = async () => {
    if (selectedTransactions.length === 0) return;
    setIsRaisingPR(true);
    try {
      await PurchaseListService.raisePRs({ transaction_ids: selectedTransactions });
      toast.success("PR(s) raised successfully!");
      setSelectedTransactions([]);
      await fetchTransactions(); // Refresh
      await fetchDetails();
    } catch (error: any) {
      toast.error(
        error?.body?.message ||
          "Failed to raise PR. Make sure all are from registered vendors.",
      );
    } finally {
      setIsRaisingPR(false);
    }
  };

  const handleSaveTransactionEdit = async () => {
    if (!editingTransaction) return;

    if (
      editingTransaction.is_provisional_vendor &&
      !editingTransaction.vendor_id &&
      !editingTransaction.new_vendor_name?.trim()
    ) {
      toast.error(
        "Please select an existing unregistered vendor or enter a new one.",
      );
      return;
    }

    const invalidItems = editingTransaction.details.filter((item: any) => {
      if (!item.conversion_factor || Number(item.conversion_factor) <= 0)
        return true;
      if (!item.vendor_uom?.trim()) return true;
      return false;
    });
    if (invalidItems.length > 0) {
      toast.error(
        "Please ensure all items have a valid Vendor UOM and a Conversion Factor greater than 0.",
      );
      return;
    }

    setIsSavingEdit(true);
    try {
      await PurchaseListService.editTransaction(editingTransaction.id, {
        vendor_id: editingTransaction.vendor_id,
        vendor_name: editingTransaction.new_vendor_name?.trim(),
        is_provisional_vendor: editingTransaction.is_provisional_vendor,
        status: "REVIEWED",
        items: editingTransaction.details.map((item: any) => ({
          list_item_id: item.purchase_list_item_id,
          qty: Number(item.qty),
          rate: Number(item.rate),
          vendor_uom: item.vendor_uom || "",
          conversion_factor: Number(item.conversion_factor),
        })),
      });
      toast.success("Transaction updated successfully!");
      setEditingTransaction(null);
      await fetchTransactions(); // Refresh
      await fetchDetails();
    } catch (error: any) {
      toast.error(error?.body?.message || "Failed to update transaction.");
    } finally {
      setIsSavingEdit(false);
    }
  };

  const stats = useMemo(() => {
    let pendingReview = 0;
    let readyForPR = 0; // REVIEWED + Registered
    let readyForInward = 0; // REVIEWED + Provisional
    let processed = 0; // PR_RAISED or INWARDED
    transactions.forEach((t) => {
      if (t.status === "PR_RAISED" || t.status === "INWARDED") processed++;
      else if (t.status === "REVIEWED") {
        if (!t.is_provisional_vendor) readyForPR++;
        else readyForInward++;
      } else {
        pendingReview++;
      }
    });
    return {
      pendingReview,
      readyForPR,
      readyForInward,
      processed,
      total: transactions.length,
    };
  }, [transactions]);

  const filteredTransactions = useMemo(() => {
    return transactions.filter((t) => {
      if (reviewFilter === "all") return true;
      if (reviewFilter === "pending")
        return t.status === "PENDING_REVIEW" || t.status === "PENDING";
      if (reviewFilter === "ready_pr")
        return t.status === "REVIEWED" && !t.is_provisional_vendor;
      if (reviewFilter === "ready_inward")
        return t.status === "REVIEWED" && t.is_provisional_vendor;
      if (reviewFilter === "processed")
        return t.status === "PR_RAISED" || t.status === "INWARDED";
      return true;
    });
  }, [transactions, reviewFilter]);

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "PENDING":
        return (
          <Badge className="bg-yellow-500/10 text-yellow-600 border-yellow-500/20">
            Pending Approval
          </Badge>
        );
      case "APPROVED":
        return (
          <Badge className="bg-blue-500/10 text-blue-600 border-blue-500/20">
            Approved / Ready
          </Badge>
        );
      case "SHOPPING":
        return (
          <Badge className="bg-purple-500/10 text-purple-600 border-purple-500/20">
            Shopping in Progress
          </Badge>
        );
      case "COMPLETED":
        return (
          <Badge className="bg-green-500/10 text-green-600 border-green-500/20">
            Completed
          </Badge>
        );
      default:
        return <Badge>{status}</Badge>;
    }
  };

  if (isLoading) {
    return (
      <div className="p-6 max-w-8xl mx-auto space-y-6 bg-background text-foreground min-h-screen">
        {/* Header Skeleton */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <Skeleton className="h-10 w-10 rounded-full" />
            <div>
              <Skeleton className="h-8 w-64 mb-2" />
              <Skeleton className="h-5 w-48" />
            </div>
          </div>
          <div className="flex items-center gap-3">
            <Skeleton className="h-10 w-32" />
          </div>
        </div>

        {/* Info Cards Skeleton */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <Skeleton key={i} className="h-24 w-full rounded-xl" />
          ))}
        </div>
        
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Skeleton className="h-20 w-full rounded-xl" />
          <Skeleton className="h-20 w-full rounded-xl" />
        </div>

        {/* Tabs Skeleton */}
        <div className="mt-8">
          <Skeleton className="h-12 w-[400px] mb-4" />
          <Skeleton className="h-64 w-full rounded-xl" />
        </div>
      </div>
    );
  }

  if (!list) return null;

  const firstSelectedTxn =
    selectedTransactions.length > 0
      ? transactions.find((t) => t.id === selectedTransactions[0])
      : null;

  return (
    <>
      <div className="p-6 max-w-8xl mx-auto space-y-6 bg-background text-foreground min-h-screen transition-colors duration-300 print:hidden">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <Button
              variant="outline"
              size="icon"
              onClick={() => router.back()}
              className="rounded-full h-10 w-10"
            >
              <ArrowLeft className="h-5 w-5" />
            </Button>
            <div>
              <h1 className="text-3xl font-bold tracking-tight">
                {list.title || "Purchase List Details"}
              </h1>
              <p className="text-muted-foreground flex items-center gap-2 mt-1">
                Internal ID:{" "}
                <span className="font-mono bg-muted px-2 py-0.5 rounded">
                  #{list.id}
                </span>
                {getStatusBadge(list.status)}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {isEditing ? (
              <>
                <Button
                  onClick={handleSave}
                  disabled={isSaving}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white shadow-lg shadow-emerald-900/10 min-w-[120px]"
                >
                  {isSaving ? (
                    <Loader2 className="h-4 w-4 animate-spin mr-2" />
                  ) : (
                    <Save className="h-4 w-4 mr-2" />
                  )}
                  {isSaving ? "Saving..." : "Save Changes"}
                </Button>
                <Button
                  variant="outline"
                  onClick={cancelEditing}
                  className="border-slate-200 text-slate-600 hover:bg-slate-50"
                >
                  <X className="h-4 w-4 mr-2" /> Cancel
                </Button>
              </>
            ) : (
              <>
                {list.status === "PENDING" && (
                  <>
                    {[1, 2, 4, 7, 10].includes(userRole as number) && (
                      <Button
                        variant="outline"
                        onClick={startEditing}
                        className="border-amber-200 text-amber-600 hover:bg-amber-50"
                      >
                        <Pencil className="h-4 w-4 mr-2" /> Edit List
                      </Button>
                    )}
                    {([7].includes(userRole as number) || canApprove) && (
                      <Button
                        onClick={handleApprove}
                        disabled={isApproving}
                        className="bg-green-600 hover:bg-green-700 text-white shadow-lg shadow-green-900/10 min-w-[140px]"
                      >
                        {isApproving ? (
                          <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                        ) : (
                          <CheckCircle className="h-4 w-4 mr-2" />
                        )}
                        {isApproving ? "Approving..." : "Approve List"}
                      </Button>
                    )}
                  </>
                )}

                {list.status !== "PENDING" && list.status !== "COMPLETED" && (
                  <>
                    <Button
                      onClick={handleGoShopping}
                      className="bg-purple-600 hover:bg-purple-700 text-white shadow-lg shadow-purple-900/10"
                    >
                      <ShoppingBasket className="h-4 w-4 mr-2" /> Go Shopping
                    </Button>
                    {canApprove && (
                      <Button
                        onClick={handleShare}
                        variant="outline"
                        className="border-blue-200 text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-900/20 shadow-sm"
                      >
                        <Share2 className="h-4 w-4 mr-2" /> Share Link
                      </Button>
                    )}
                  </>
                )}

                <Button
                  variant="secondary"
                  onClick={() => window.print()}
                  className="hidden md:flex bg-slate-100 hover:bg-slate-200 text-slate-900"
                >
                  Print List
                </Button>
              </>
            )}
          </div>
        </div>

        {/* Info Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
          <div className="p-4 rounded-xl border bg-card shadow-sm flex items-start gap-3">
            <div className="p-2 rounded-lg bg-slate-500/10 text-slate-600">
              <Pencil className="h-5 w-5" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-semibold text-muted-foreground uppercase">
                List Title
              </p>
              {isEditing ? (
                <Input
                  value={editMetadata.title}
                  onChange={(e) =>
                    setEditMetadata({ ...editMetadata, title: e.target.value })
                  }
                  placeholder="Enter list title..."
                  className="bg-background mt-1"
                />
              ) : (
                <p className="font-medium truncate">{list.title || "N/A"}</p>
              )}
            </div>
          </div>
          <div className="p-4 rounded-xl border bg-card shadow-sm flex items-start gap-3">
            <div className="p-2 rounded-lg bg-indigo-500/10 text-indigo-600">
              <Tag className="h-5 w-5" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-muted-foreground uppercase">
                  Type
                </p>
                {isFetchingDropdowns && (
                  <Loader2 className="h-3 w-3 animate-spin text-muted-foreground" />
                )}
              </div>
              {isEditing ? (
                <Combobox
                  options={globalMRType.map((t) => ({
                    label: t.name,
                    value: t.name,
                  }))}
                  value={editMetadata.type}
                  onChange={(val) =>
                    setEditMetadata({ ...editMetadata, type: val })
                  }
                  placeholder={isFetchingDropdowns ? "Loading..." : "Select Type"}
                  disabled={isFetchingDropdowns}
                />
              ) : (
                <p className="font-medium truncate">{list.type_name}</p>
              )}
            </div>
          </div>
          <div className="p-4 rounded-xl border bg-card shadow-sm flex items-start gap-3">
            <div className="p-2 rounded-lg bg-blue-500/10 text-blue-600">
              <Building className="h-5 w-5" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-muted-foreground uppercase">
                  Department
                </p>
                {isFetchingDropdowns && (
                  <Loader2 className="h-3 w-3 animate-spin text-muted-foreground" />
                )}
              </div>
              {isEditing ? (
                <Combobox
                  options={globalMRDepartment.map((d) => ({
                    label: d.name,
                    value: d.name,
                  }))}
                  value={editMetadata.department}
                  onChange={(val) =>
                    setEditMetadata({ ...editMetadata, department: val })
                  }
                  placeholder={
                    isFetchingDropdowns ? "Loading..." : "Select Department"
                  }
                  disabled={isFetchingDropdowns}
                />
              ) : (
                <p className="font-medium truncate">{list.department_name}</p>
              )}
            </div>
          </div>
          <div className="p-4 rounded-xl border bg-card shadow-sm flex items-start gap-3">
            <div className="p-2 rounded-lg bg-orange-500/10 text-orange-600">
              <MapPin className="h-5 w-5" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-muted-foreground uppercase">
                  Location
                </p>
                {isFetchingDropdowns && (
                  <Loader2 className="h-3 w-3 animate-spin text-muted-foreground" />
                )}
              </div>
              {isEditing ? (
                <Combobox
                  options={globalMRLocation.map((l) => ({
                    label: l.name,
                    value: l.name,
                  }))}
                  value={editMetadata.location}
                  onChange={(val) =>
                    setEditMetadata({ ...editMetadata, location: val })
                  }
                  placeholder={
                    isFetchingDropdowns ? "Loading..." : "Select Location"
                  }
                  disabled={isFetchingDropdowns}
                />
              ) : (
                <p className="font-medium truncate">{list.location_name}</p>
              )}
            </div>
          </div>
          <div className="p-4 rounded-xl border bg-card shadow-sm flex items-start gap-3">
            <div className="p-2 rounded-lg bg-emerald-500/10 text-emerald-600">
              <Calendar className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-semibold text-muted-foreground uppercase">
                Created On
              </p>
              <p className="font-medium">{formatCustomDate(list.created_at)}</p>
            </div>
          </div>
          <div className="p-4 rounded-xl border bg-card shadow-sm flex items-start gap-3">
            {!isEditing ? (
              <Popover open={isDeadlinePopoverOpen} onOpenChange={(open) => {
                setIsDeadlinePopoverOpen(open);
                if (open && list?.deadline) setExtendDeadlineDate(list.deadline);
              }}>
                <PopoverTrigger asChild>
                  <div className="p-2 rounded-lg bg-red-500/10 text-red-600 cursor-pointer hover:bg-red-500/20 transition-colors" title="Extend Deadline">
                    <Calendar className="h-5 w-5" />
                  </div>
                </PopoverTrigger>
                <PopoverContent className="w-80">
                  <div className="space-y-4">
                    <h4 className="font-semibold text-sm flex items-center gap-2"><Calendar className="w-4 h-4 text-red-500"/> Extend Deadline</h4>
                    <p className="text-xs text-muted-foreground">Select a new deadline for this purchase list. Past dates are not allowed.</p>
                    <Input
                      type="date"
                      min={new Date().toISOString().split("T")[0]}
                      value={extendDeadlineDate}
                      onChange={(e) => setExtendDeadlineDate(e.target.value)}
                    />
                    <div className="flex justify-end gap-2">
                      <Button variant="outline" size="sm" onClick={() => setIsDeadlinePopoverOpen(false)}>Cancel</Button>
                      <Button size="sm" disabled={!extendDeadlineDate || isExtendingDeadline} onClick={handleExtendDeadline}>
                        {isExtendingDeadline ? <Loader2 className="w-4 h-4 animate-spin" /> : "Save"}
                      </Button>
                    </div>
                  </div>
                </PopoverContent>
              </Popover>
            ) : (
              <div className="p-2 rounded-lg bg-red-500/10 text-red-600">
                <Calendar className="h-5 w-5" />
              </div>
            )}
            <div className="flex-1 min-w-0">
              <p className="text-xs font-semibold text-muted-foreground uppercase">
                Deadline
              </p>
              {isEditing ? (
                <Input
                  type="date"
                  value={editMetadata.deadline}
                  onChange={(e) =>
                    setEditMetadata({ ...editMetadata, deadline: e.target.value })
                  }
                  className="bg-background mt-1"
                />
              ) : (
                <p
                  className={`font-medium truncate ${
                    list.deadline &&
                    new Date(list.deadline) < new Date() &&
                    list.status !== "COMPLETED"
                      ? "text-red-500 font-bold"
                      : ""
                  }`}
                >
                  {list.deadline ? formatDateOnly(list.deadline) : "N/A"}
                </p>
              )}
            </div>
          </div>
        </div>

        <div className="p-4 rounded-xl border bg-card shadow-sm flex items-start gap-3 w-full max-w-2xl">
          <div className="p-2 rounded-lg bg-slate-500/10 text-slate-600">
            <ShoppingBag className="h-5 w-5" />
          </div>
          <div className="flex-1">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-muted-foreground uppercase">
                Reason for Purchase
              </p>
              {isFetchingDropdowns && (
                <Loader2 className="h-3 w-3 animate-spin text-muted-foreground" />
              )}
            </div>
            {isEditing ? (
              <Combobox
                options={globalMRReason.map((r) => ({
                  label: r.name,
                  value: r.name,
                }))}
                value={editMetadata.reason}
                onChange={(val) =>
                  setEditMetadata({ ...editMetadata, reason: val })
                }
                placeholder={isFetchingDropdowns ? "Loading..." : "Select Reason"}
                disabled={isFetchingDropdowns}
              />
            ) : (
              <p className="font-medium italic">"{list.reason_name}"</p>
            )}
          </div>
        </div>

        <div className="p-4 rounded-xl border bg-card shadow-sm flex items-start gap-3 w-full max-w-2xl mt-4">
          <div className="p-2 rounded-lg bg-slate-500/10 text-slate-600">
            <Tag className="h-5 w-5" />
          </div>
          <div className="flex-1">
            <p className="text-xs font-semibold text-muted-foreground uppercase">
              Remarks
            </p>
            {isEditing ? (
              <Input
                value={editMetadata.remarks}
                onChange={(e) =>
                  setEditMetadata({ ...editMetadata, remarks: e.target.value })
                }
                placeholder="Remarks..."
                className="bg-background mt-1"
              />
            ) : (
              <p className="font-medium italic">{list.remarks || "No remarks"}</p>
            )}
          </div>
        </div>

        {/* Interactive Tabs */}
        <Tabs defaultValue="items" className="w-full">
          <TabsList className="mb-4">
            <TabsTrigger value="items" className="gap-2">
              <ShoppingBag className="h-4 w-4" /> Requested Items
            </TabsTrigger>
            {list.status !== "PENDING" && (
              <TabsTrigger value="reviews" className="gap-2">
                <FileCheck2 className="h-4 w-4" /> Transactions Review
              </TabsTrigger>
            )}
            {list.status !== "PENDING" && (
              <TabsTrigger value="lifecycle" className="gap-2">
                <GitBranch className="h-4 w-4" /> Lifecycle
              </TabsTrigger>
            )}
            {list.status !== "PENDING" && (
              <TabsTrigger value="sla" className="gap-2">
                <AlertTriangle className="h-4 w-4" /> SLA Track
              </TabsTrigger>
            )}
          </TabsList>

          <TabsContent value="items" className="space-y-6 m-0">
            {/* Items Table */}
            <div className="rounded-2xl border bg-card overflow-hidden shadow-sm">
              <div className="p-4 border-b bg-muted/30 flex justify-between items-center">
                <h3 className="font-bold text-lg">Requested Items</h3>
                {isEditing && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={handleAddItem}
                    className="bg-indigo-50 border-indigo-200 text-indigo-600 hover:bg-indigo-100"
                  >
                    <Plus className="h-4 w-4 mr-2" /> Add Item
                  </Button>
                )}
              </div>

              {/* Search Bar */}
              <div className="p-4 border-b bg-muted/10">
                <div className="relative max-w-md">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    placeholder="Search items by SKU or Name..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="pl-10 h-10 bg-background"
                  />
                  {searchQuery && (
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => setSearchQuery("")}
                      className="absolute right-1 top-1/2 -translate-y-1/2 h-8 w-8 hover:bg-transparent"
                    >
                      <X className="h-4 w-4 text-muted-foreground" />
                    </Button>
                  )}
                </div>
              </div>
              <Table>
                <TableHeader>
                  <TableRow>
                    {isEditing && <TableHead className="w-[50px]"></TableHead>}
                    <TableHead>SKU</TableHead>
                    <TableHead>Product Name</TableHead>
                    <TableHead className="text-right">Requested Qty</TableHead>
                    {!isEditing && (
                      <TableHead className="text-right">Purchased Qty</TableHead>
                    )}
                    {!isEditing && <TableHead>Status</TableHead>}
                    {isEditing && <TableHead className="w-[50px]"></TableHead>}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {isEditing
                    ? filteredEditItems.map((item, idx) => {
                        const originalIndex = (item as any).originalIndex;
                        const imageUrl = skuToImage[item.sku];
                        return (
                          <TableRow key={originalIndex}>
                            <TableCell>
                              <div
                                className={`h-10 w-10 rounded border bg-muted flex items-center justify-center overflow-hidden transition-all ${
                                  imageUrl
                                    ? "cursor-pointer hover:ring-2 hover:ring-primary"
                                    : ""
                                }`}
                                onClick={() =>
                                  imageUrl && setSelectedImage(imageUrl)
                                }
                              >
                                {imageUrl ? (
                                  <img
                                    src={imageUrl}
                                    alt=""
                                    className="object-cover h-full w-full"
                                  />
                                ) : (
                                  <ShoppingBag className="h-4 w-4 opacity-20" />
                                )}
                              </div>
                            </TableCell>
                            <TableCell className="min-w-[200px]">
                              <div className="flex flex-col gap-1">
                                <div className="flex items-center gap-2">
                                  <OptimizedCombobox
                                    options={skuOptions}
                                    value={item.sku}
                                    onChange={(val) =>
                                      handleItemChange(originalIndex, "sku", val)
                                    }
                                    placeholder={
                                      isFetchingDropdowns
                                        ? "Loading..."
                                        : "Search SKU..."
                                    }
                                    disabled={isFetchingDropdowns}
                                  />
                                  {isFetchingDropdowns && (
                                    <Loader2 className="h-3 w-3 animate-spin" />
                                  )}
                                </div>
                                {duplicateSkus.has(item.sku) && (
                                  <span className="text-[10px] font-bold text-red-500 uppercase flex items-center gap-1 mt-0.5">
                                    <span className="h-1 w-1 rounded-full bg-red-500 animate-pulse" />
                                    Product already added
                                  </span>
                                )}
                              </div>
                            </TableCell>
                            <TableCell>
                              <span className="font-medium">
                                {globalSkus.find((s) => s.sku === item.sku)?.name ||
                                  "—"}
                              </span>
                            </TableCell>
                            <TableCell className="text-right">
                              <div className="flex items-center justify-end gap-2">
                                <Input
                                  type="number"
                                  value={item.qty}
                                  onChange={(e) =>
                                    handleItemChange(
                                      originalIndex,
                                      "qty",
                                      e.target.value,
                                    )
                                  }
                                  className="w-20 text-right font-bold"
                                  min="1"
                                />
                                <span className="text-xs text-muted-foreground">
                                  {item.uom}
                                </span>
                              </div>
                            </TableCell>
                            <TableCell>
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => handleRemoveItem(originalIndex)}
                                disabled={editItems.length === 1}
                                className="text-red-500 hover:text-red-700 hover:bg-red-50"
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </TableCell>
                          </TableRow>
                        );
                      })
                    : filteredViewItems?.map((item: any) => {
                        const remains = item.requested_qty - item.purchased_qty;
                        return (
                          <TableRow key={item.id}>
                            <TableCell className="font-mono text-indigo-600">
                              {item.sku}
                            </TableCell>
                            <TableCell>
                              <div className="flex items-center gap-3">
                                <div
                                  className="group relative h-10 w-10 rounded bg-muted flex items-center justify-center overflow-hidden border cursor-pointer hover:ring-2 hover:ring-primary transition-all"
                                  onClick={() =>
                                    item.image_url &&
                                    setSelectedImage(item.image_url)
                                  }
                                >
                                  {item.image_url ? (
                                    <>
                                      <img
                                        src={item.image_url}
                                        alt=""
                                        className="object-cover h-full w-full"
                                      />
                                      <div className="absolute inset-0 bg-black/40 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                                        <Search className="h-4 w-4 text-white" />
                                      </div>
                                    </>
                                  ) : (
                                    <ShoppingBag className="h-4 w-4 opacity-20" />
                                  )}
                                </div>
                                <span className="font-medium">
                                  {item.product_name}
                                </span>
                              </div>
                            </TableCell>
                            <TableCell className="text-right font-bold">
                              {item.requested_qty}{" "}
                              <span className="text-xs text-muted-foreground font-normal">
                                {item.uom}
                              </span>
                            </TableCell>
                            <TableCell className="text-right text-emerald-600 font-bold">
                              {item.purchased_qty}
                            </TableCell>
                            <TableCell>
                              {item.purchased_qty >= item.requested_qty ? (
                                <Badge
                                  variant="outline"
                                  className="bg-green-500/10 text-green-600 border-green-500/20"
                                >
                                  Fulfilled
                                </Badge>
                              ) : item.purchased_qty > 0 ? (
                                <Badge
                                  variant="outline"
                                  className="bg-orange-500/10 text-orange-600 border-orange-500/20"
                                >
                                  Partial ({remains} left)
                                </Badge>
                              ) : (
                                <Badge
                                  variant="outline"
                                  className="text-muted-foreground"
                                >
                                  Pending
                                </Badge>
                              )}
                            </TableCell>
                          </TableRow>
                        );
                      })}
                </TableBody>
              </Table>
            </div>
          </TabsContent>

          <TabsContent value="reviews" className="m-0">
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                <div>
                  <h3 className="font-bold text-lg">Transactions Review</h3>
                  <div className="flex flex-wrap gap-2 text-[11px] mt-1.5 font-semibold">
                    <button
                      onClick={() => setReviewFilter("all")}
                      className={`px-2.5 py-1 rounded-full transition-all border ${
                        reviewFilter === "all"
                          ? "bg-slate-800 text-white border-slate-800 shadow-sm"
                          : "bg-slate-50 text-slate-500 border-slate-200 hover:border-slate-300"
                      }`}
                    >
                      All ({transactions.length})
                    </button>
                    <button
                      onClick={() => setReviewFilter("pending")}
                      className={`px-2.5 py-1 rounded-full transition-all border ${
                        reviewFilter === "pending"
                          ? "bg-amber-600 text-white border-amber-600 shadow-sm"
                          : "bg-amber-50 text-amber-600 border-amber-200 hover:border-amber-300"
                      }`}
                    >
                      {stats.pendingReview} Pending Review
                    </button>
                    <button
                      onClick={() => setReviewFilter("ready_pr")}
                      className={`px-2.5 py-1 rounded-full transition-all border ${
                        reviewFilter === "ready_pr"
                          ? "bg-indigo-600 text-white border-indigo-600 shadow-sm"
                          : "bg-indigo-50 text-indigo-600 border-indigo-200 hover:border-indigo-300"
                      }`}
                    >
                      {stats.readyForPR} Ready for PR Creation
                    </button>
                    <button
                      onClick={() => setReviewFilter("ready_inward")}
                      className={`px-2.5 py-1 rounded-full transition-all border ${
                        reviewFilter === "ready_inward"
                          ? "bg-orange-600 text-white border-orange-600 shadow-sm"
                          : "bg-orange-50 text-orange-600 border-orange-200 hover:border-orange-300"
                      }`}
                    >
                      {stats.readyForInward} Ready for Inward
                    </button>
                    <button
                      onClick={() => setReviewFilter("processed")}
                      className={`px-2.5 py-1 rounded-full transition-all border ${
                        reviewFilter === "processed"
                          ? "bg-emerald-600 text-white border-emerald-600 shadow-sm"
                          : "bg-emerald-50 text-emerald-600 border-emerald-200 hover:border-emerald-300"
                      }`}
                    >
                      {stats.processed} Processed
                    </button>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  {stats.processed === stats.total &&
                    stats.total > 0 &&
                    list?.status !== "COMPLETED" && (
                      <Button
                        onClick={handleCompleteList}
                        disabled={isCompleting}
                        variant="outline"
                        className="border-emerald-200 text-emerald-600 hover:bg-emerald-50"
                      >
                        {isCompleting ? (
                          <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                        ) : (
                          <CheckCircle2 className="h-4 w-4 mr-2" />
                        )}
                        Close Purchase List
                      </Button>
                    )}
                  <Button
                    onClick={handleRaisePR}
                    disabled={selectedTransactions.length === 0 || isRaisingPR}
                    className="bg-indigo-600 hover:bg-indigo-700 text-white shadow-lg"
                  >
                    {isRaisingPR ? (
                      <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                    ) : (
                      <FileCheck2 className="h-4 w-4 mr-2" />
                    )}
                    Raise PR ({selectedTransactions.length})
                  </Button>
                </div>
              </div>

              {isFetchingTransactions ? (
                <div className="flex p-10 justify-center">
                  <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
                </div>
              ) : transactions.length === 0 ? (
                <div className="p-10 text-center border border-dashed rounded-2xl bg-card text-muted-foreground">
                  <ShoppingBag className="h-10 w-10 mx-auto mb-3 opacity-20" />
                  <p>No market transactions recorded yet.</p>
                </div>
              ) : (
                <div className="space-y-4">
                  {(() => {
                    const displayedTransactions = firstSelectedTxn
                      ? filteredTransactions.filter(
                          (t: any) =>
                            t.vendor_id === firstSelectedTxn.vendor_id &&
                            t.is_provisional_vendor ===
                              firstSelectedTxn.is_provisional_vendor,
                        )
                      : filteredTransactions;

                    return displayedTransactions.map((txn: any) => {
                      return (
                        <div
                          key={txn.id}
                          className={`p-5 border rounded-2xl bg-card shadow-sm space-y-4 transition-all ${
                            selectedTransactions.includes(txn.id)
                              ? "border-indigo-500 ring-1 ring-indigo-500 bg-indigo-50/10"
                              : "hover:border-slate-300"
                          }`}
                        >
                          <div className="flex justify-between items-start border-b pb-3 border-slate-600">
                            <div className="flex items-start gap-4">
                              <Checkbox
                                checked={selectedTransactions.includes(txn.id)}
                                onCheckedChange={() => toggleTransaction(txn.id)}
                                disabled={
                                  txn.status !== "REVIEWED" ||
                                  txn.is_provisional_vendor
                                }
                                className="mt-1 border-slate-300 data-[state=checked]:bg-indigo-600 data-[state=checked]:border-indigo-600"
                              />
                              <div>
                                <p className="font-bold text-lg flex items-center gap-2">
                                  {txn.vendor_name}
                                  {txn.is_provisional_vendor && (
                                    <Badge
                                      variant="outline"
                                      className="text-[10px] bg-slate-100 text-slate-600 border-none uppercase"
                                    >
                                      Unregistered Vendor
                                    </Badge>
                                  )}
                                </p>
                                <p className="text-xs text-muted-foreground mt-0.5">
                                  Transaction ID: #{txn.id} •{" "}
                                  {formatCustomDate(txn.transaction_date)}
                                </p>
                              </div>
                            </div>
                            <div className="flex items-center gap-2">
                              {txn.status === "PR_RAISED" ? (
                                <Badge
                                  className="bg-emerald-500/10 text-emerald-600 border-none font-bold cursor-pointer hover:bg-emerald-500/20"
                                  onClick={() => {
                                    window.open(
                                      `/procurement/prs/${txn.pr_id}`,
                                      "_blank",
                                    );
                                  }}
                                >
                                  PR Raised (#{txn.pr_id})
                                </Badge>
                              ) : txn.status === "INWARDED" ? (
                                <Badge className="bg-emerald-500/10 text-emerald-600 border-none font-bold">
                                  Gate Inward Done
                                </Badge>
                              ) : txn.status === "REVIEWED" ? (
                                <Badge className="bg-indigo-500/10 text-indigo-600 border-none font-bold">
                                  Reviewed
                                </Badge>
                              ) : (
                                <Badge
                                  variant="outline"
                                  className="text-amber-600 bg-amber-500/10 border-none font-bold"
                                >
                                  Pending Review
                                </Badge>
                              )}
                              {(txn.status === "PENDING_REVIEW" ||
                                txn.status === "PENDING") && (
                                <div className="flex gap-1 ml-1">
                                  <Button
                                    title="Review / Edit Transaction"
                                    variant="outline"
                                    size="sm"
                                    className="h-8 p-1.5 text-slate-500 hover:text-slate-800 bg-white"
                                    onClick={() => {
                                      const clonedTxn = JSON.parse(
                                        JSON.stringify(txn),
                                      );
                                      clonedTxn.details = clonedTxn.details.map(
                                        (d: any) => {
                                          const internalUom =
                                            list.items?.find(
                                              (i: any) => i.sku === d.sku,
                                            )?.uom || "";
                                          return {
                                            ...d,
                                            conversion_factor: d.conversion_factor,
                                            vendor_uom: d.vendor_uom || "",
                                            internal_uom: internalUom,
                                            conversion_type: "ratio",
                                            total_converted_qty: parseFloat(
                                              (
                                                d.qty * (d.conversion_factor || 1)
                                              ).toFixed(2),
                                            ),
                                          };
                                        },
                                      );
                                      setEditingTransaction(clonedTxn);
                                    }}
                                  >
                                    <Pencil className="h-4 w-4 mr-1.5" /> Review
                                  </Button>
                                </div>
                              )}
                            </div>
                          </div>

                          {/* Items list per transaction */}
                          <div className="pl-9 space-y-2.5">
                            <div className="grid grid-cols-12 text-xs font-semibold text-slate-400 uppercase tracking-wider pb-1">
                              <div className="col-span-8">Product</div>
                              <div className="col-span-2 text-right">Qty</div>
                              <div className="col-span-2 text-right">Amount</div>
                            </div>
                            {txn.details?.map((item: any) => {
                              const internalUom =
                                list.items?.find((i: any) => i.sku === item.sku)
                                  ?.uom || "PCS";
                              return (
                                <div
                                  key={item.id}
                                  className="grid grid-cols-12 text-sm items-center py-2 border-t border-slate-500 last:border-b-0"
                                >
                                  <div className="col-span-8 flex items-center gap-3">
                                    <div className="flex-shrink-0">
                                      {item.image_url || skuToImage[item.sku] ? (
                                        <Popover>
                                          <PopoverTrigger asChild>
                                            <div className="relative w-10 h-10 border rounded-lg overflow-hidden cursor-zoom-in hover:border-indigo-500 transition-all bg-slate-50 group">
                                              <img
                                                src={
                                                  item.image_url ||
                                                  skuToImage[item.sku]
                                                }
                                                alt={item.product_name}
                                                className="w-full h-full object-cover group-hover:scale-110 transition-transform"
                                              />
                                            </div>
                                          </PopoverTrigger>
                                          <PopoverContent className="w-80 p-0 border-none bg-transparent shadow-none">
                                            <div className="bg-white dark:bg-slate-900 p-2 rounded-xl border-4 border-indigo-500/20 shadow-2xl flex flex-col items-center">
                                              <div className="w-full aspect-square bg-slate-50 dark:bg-slate-950 rounded-lg flex items-center justify-center overflow-hidden border border-slate-100 dark:border-slate-800">
                                                <img
                                                  src={
                                                    item.image_url ||
                                                    skuToImage[item.sku]
                                                  }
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
                                        <div className="w-10 h-10 bg-slate-50 dark:bg-slate-800 rounded-lg flex items-center justify-center border border-dashed border-slate-200">
                                          <ShoppingBag className="h-4 w-4 opacity-10" />
                                        </div>
                                      )}
                                    </div>
                                    <div className="flex flex-col justify-center overflow-hidden">
                                      <span className="font-bold text-slate-800 dark:text-slate-200 truncate">
                                        {item.product_name || "Unknown Item"}
                                      </span>
                                      <span className="font-mono text-[10px] text-muted-foreground">
                                        {item.sku}
                                      </span>
                                    </div>
                                  </div>
                                  <div className="col-span-2 text-right">
                                    <div className="font-bold text-slate-800 dark:text-slate-200">
                                      {item.qty}{" "}
                                      <span className="text-[10px] font-normal text-muted-foreground bg-slate-100 dark:bg-slate-800 px-1 rounded ml-0.5">
                                        {item.vendor_uom}
                                      </span>
                                    </div>
                                    <div className="text-[9.5px] text-indigo-600 dark:text-indigo-400 font-bold mt-0.5">
                                      →{" "}
                                      {parseFloat(
                                        (
                                          item.qty * (item.conversion_factor || 1)
                                        ).toFixed(2),
                                      )}{" "}
                                      {internalUom}
                                    </div>
                                  </div>
                                  <div className="col-span-2 text-right">
                                    <div className="tabular-nums text-slate-700 font-semibold italic">
                                      ₹{item.rate}
                                    </div>
                                    <div className="text-[10px] text-slate-400 font-medium">
                                      Total Paid
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    });
                  })()}
                </div>
              )}
            </div>
          </TabsContent>

          <TabsContent value="lifecycle" className="m-0">
            <PurchaseListLifecycleTab purchaseListId={purchaseListId} />
          </TabsContent>

          <TabsContent value="sla" className="m-0">
            <PurchaseListSLATab purchaseListId={purchaseListId} />
          </TabsContent>
        </Tabs>

        {/* Transactions Info */}
        {!isEditing && list.status !== "PENDING" && list.status !== "COMPLETED" && (
          <div className="flex flex-col md:flex-row items-center justify-center gap-6 p-8 bg-indigo-50 dark:bg-indigo-900/10 rounded-2xl border border-dashed border-indigo-200">
            <div className="text-center md:text-left">
              <p className="text-indigo-900 dark:text-indigo-100 font-bold text-lg mb-1">
                On-Ground Action Required
              </p>
              <p className="text-indigo-600/80 dark:text-indigo-400/80 text-sm">
                You can either go to the shopping view directly or share the link
                with your on-market team.
              </p>
            </div>
            <div className="flex gap-3">
              <Button
                onClick={handleGoShopping}
                className="bg-indigo-600 hover:bg-indigo-700"
              >
                <ShoppingBasket className="h-4 w-4 mr-2" /> Start Shopping
              </Button>
              <Button
                variant="outline"
                onClick={handleShare}
                className="border-indigo-200 text-indigo-600"
              >
                <Share2 className="h-4 w-4 mr-2" /> Copy Link
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* Print Section (Hidden on screen) */}
      <div className="hidden print:block p-10 bg-white min-h-screen text-black">
        <div className="border-b pb-4 mb-6">
          <div className="flex justify-between items-baseline mb-2">
            <h1 className="text-2xl font-bold uppercase">Purchase Requisition</h1>
            <p className="text-sm font-semibold">
              Created: {formatCustomDate(list.created_at)}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-x-2 text-[11px] uppercase text-gray-600">
            <span>
              ID: <strong>#{list.id}</strong>
            </span>
            <span className="text-gray-300">|</span>
            <span>
              Dept: <strong>{list.department_name}</strong>
            </span>
            <span className="text-gray-300">|</span>
            <span>
              Type: <strong>{list.type_name}</strong>
            </span>
            <span className="text-gray-300">|</span>
            <span>
              Reason: <strong>{list.reason_name}</strong>
            </span>
          </div>
        </div>

        <div className="border rounded-lg overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 border-b">
              <tr>
                <th className="px-2 py-4 text-center font-bold border-r w-12 text-[11px]">
                  Sl. No.
                </th>
                <th className="px-2 py-4 text-center font-bold border-r w-24 text-[11px]">
                  Image
                </th>
                <th className="px-4 py-4 text-left font-bold border-r w-36 text-[11px]">
                  SKU
                </th>
                <th className="px-4 py-4 text-left font-bold text-[11px]">
                  Product Name
                </th>
                <th className="px-4 py-4 text-right font-bold w-32 text-[11px]">
                  Requested Qty
                </th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {list.items?.map((item: any, idx: number) => (
                <tr key={item.id} className="min-h-[100px]">
                  <td className="px-2 py-6 text-center font-bold border-r text-xs">
                    {idx + 1}
                  </td>
                  <td className="px-2 py-6 border-r">
                    <div className="w-20 h-20 mx-auto bg-gray-50 rounded flex items-center justify-center overflow-hidden border border-gray-100">
                      {item.image_url ? (
                        <img
                          src={item.image_url}
                          alt=""
                          className="w-full h-full object-contain"
                        />
                      ) : (
                        <ShoppingBag className="w-6 h-6 opacity-10" />
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-6 font-mono border-r text-[10px] break-all">
                    {item.sku}
                  </td>
                  <td className="px-4 py-6 text-[11px] font-bold leading-relaxed whitespace-normal max-w-md">
                    {item.product_name}
                  </td>
                  <td className="px-4 py-6 text-right font-black text-sm">
                    {item.requested_qty}{" "}
                    <span className="text-[10px] font-normal text-gray-500 block mt-1">
                      {item.uom}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="mt-12 pt-8 border-t flex justify-between">
          <div className="text-center w-40">
            <div className="border-b border-black h-8 mb-2"></div>
            <p className="text-[10px] font-bold uppercase">Prepared By</p>
          </div>
          <div className="text-center w-40">
            <div className="border-b border-black h-8 mb-2"></div>
            <p className="text-[10px] font-bold uppercase">Store Head</p>
          </div>
          <div className="text-center w-40">
            <div className="border-b border-black h-8 mb-2"></div>
            <p className="text-[10px] font-bold uppercase">Approved By</p>
          </div>
        </div>
      </div>

      {/* Image Preview Dialog */}
      <Dialog
        open={!!selectedImage}
        onOpenChange={(open) => !open && setSelectedImage(null)}
      >
        <DialogContent className="max-w-3xl p-0 overflow-hidden bg-transparent border-none shadow-none">
          <DialogHeader className="sr-only">
            <DialogTitle>Image Preview</DialogTitle>
          </DialogHeader>
          {selectedImage && (
            <div className="relative aspect-square w-full h-full flex items-center justify-center">
              <img
                src={selectedImage}
                alt="Product Preview"
                className="max-w-full max-h-[80vh] object-contain rounded-lg shadow-2xl"
              />
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Edit Transaction Dialog */}
      <Dialog
        open={!!editingTransaction}
        onOpenChange={(open) => !open && setEditingTransaction(null)}
      >
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Edit Transaction #{editingTransaction?.id}</DialogTitle>
          </DialogHeader>

          {editingTransaction && (
            <div className="space-y-6 pt-4">
              <div className="space-y-4">
                <h4 className="font-semibold text-sm uppercase text-muted-foreground">
                  Vendor Mapping
                </h4>
                <div className="flex items-center gap-2 mb-2 bg-muted/30 p-3 rounded-lg">
                  <Checkbox
                    checked={editingTransaction.is_provisional_vendor}
                    onCheckedChange={(c) =>
                      setEditingTransaction({
                        ...editingTransaction,
                        is_provisional_vendor: !!c,
                        vendor_id: null,
                      })
                    }
                  />
                  <div className="text-sm font-medium">
                    Map to a Unregistered Vendor?
                  </div>
                </div>

                {editingTransaction.is_provisional_vendor ? (
                  <div className="space-y-4">
                    <div className="flex flex-col sm:flex-row items-center gap-4">
                      <div className="flex-1 w-full flex items-center gap-2">
                        <Combobox
                          options={
                            globalVendors
                              ?.filter((v: any) => v.is_provisional)
                              .map((v: any) => ({
                                label: v.name,
                                value: v.id.toString(),
                              })) || []
                          }
                          value={editingTransaction.vendor_id?.toString() || ""}
                          onChange={(val) =>
                            setEditingTransaction({
                              ...editingTransaction,
                              vendor_id: val ? Number(val) : null,
                              new_vendor_name: undefined,
                            })
                          }
                          placeholder="Select Unregistered Vendor"
                          disabled={!!editingTransaction.new_vendor_name}
                        />
                        {editingTransaction.vendor_id &&
                          !editingTransaction.new_vendor_name && (
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() =>
                                setEditingTransaction({
                                  ...editingTransaction,
                                  vendor_id: null,
                                })
                              }
                              className="h-8 w-8 text-muted-foreground hover:text-red-500"
                              title="Clear Vendor"
                            >
                              <X className="h-4 w-4" />
                            </Button>
                          )}
                      </div>
                      <span className="text-xs font-bold text-muted-foreground uppercase shrink-0">
                        OR
                      </span>
                      <div className="flex-1 w-full">
                        <Input
                          placeholder="Add New Unregistered Vendor"
                          value={editingTransaction.new_vendor_name || ""}
                          onChange={(e) =>
                            setEditingTransaction({
                              ...editingTransaction,
                              new_vendor_name: e.target.value,
                              vendor_id: null,
                            })
                          }
                          disabled={!!editingTransaction.vendor_id}
                        />
                      </div>
                    </div>
                    {!editingTransaction.vendor_id &&
                      !editingTransaction.new_vendor_name && (
                        <p className="text-xs text-amber-500">
                          Please select an existing unregistered vendor or enter a
                          new one.
                        </p>
                      )}
                  </div>
                ) : (
                  <Combobox
                    options={
                      globalVendors
                        ?.filter((v: any) => !v.is_provisional)
                        .map((v: any) => ({
                          label: v.name,
                          value: v.id.toString(),
                        })) || []
                    }
                    value={editingTransaction.vendor_id?.toString() || ""}
                    onChange={(val) =>
                      setEditingTransaction({
                        ...editingTransaction,
                        vendor_id: val ? Number(val) : null,
                      })
                    }
                    placeholder="Select Registered Vendor"
                  />
                )}
              </div>

              <div className="space-y-3">
                <h4 className="font-semibold text-sm uppercase text-muted-foreground">
                  Items
                </h4>
                {editingTransaction.details?.map((item: any, idx: number) => {
                  const internalUom =
                    list.items?.find((i: any) => i.sku === item.sku)?.uom || "PCS";
                  const conv = item.conversion_factor
                    ? Number(item.conversion_factor)
                    : 1;
                  const finalQty = parseFloat(
                    (Number(item.qty || 0) * conv).toFixed(2),
                  );

                  return (
                    <div
                      key={item.id}
                      className="grid grid-cols-12 gap-x-3 gap-y-4 items-end bg-slate-50 dark:bg-slate-900/50 p-4 rounded-xl border border-slate-200 dark:border-slate-800 transition-all hover:bg-slate-100 dark:hover:bg-slate-900 shadow-sm font-sans"
                    >
                      {/* Product Column */}
                      <div className="col-span-12 lg:col-span-3 flex items-center gap-3">
                        <div className="flex-shrink-0">
                          {item.image_url || skuToImage[item.sku] ? (
                            <Popover>
                              <PopoverTrigger asChild>
                                <div className="relative w-12 h-12 border rounded-lg overflow-hidden cursor-zoom-in hover:border-indigo-500 transition-all bg-white group shadow-sm">
                                  <img
                                    src={item.image_url || skuToImage[item.sku]}
                                    alt={item.product_name}
                                    className="w-full h-full object-cover group-hover:scale-110 transition-transform"
                                  />
                                </div>
                              </PopoverTrigger>
                              <PopoverContent className="w-80 p-0 border-none bg-transparent shadow-none z-[100]">
                                <div className="bg-white dark:bg-slate-900 p-2 rounded-xl border-4 border-indigo-500/20 shadow-2xl flex flex-col items-center">
                                  <div className="w-full aspect-square bg-slate-50 dark:bg-slate-950 rounded-lg flex items-center justify-center overflow-hidden border border-slate-100 dark:border-slate-800">
                                    <img
                                      src={item.image_url || skuToImage[item.sku]}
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
                            <div className="w-12 h-12 bg-white dark:bg-slate-950 rounded-lg flex items-center justify-center border border-dashed border-slate-200">
                              <ShoppingBag className="h-4 w-4 opacity-10" />
                            </div>
                          )}
                        </div>
                        <div className="flex flex-col justify-center space-y-1 overflow-hidden">
                          <span className="font-bold text-slate-800 dark:text-slate-100 text-sm leading-tight truncate">
                            {item.product_name}
                          </span>
                          <span className="font-mono text-[9px] text-muted-foreground uppercase tracking-widest">
                            {item.sku}
                          </span>
                          <div className="mt-1 text-[10px] font-bold text-indigo-600 dark:text-indigo-400 bg-indigo-100/40 dark:bg-indigo-900/40 w-fit px-2 py-0.5 rounded border border-indigo-200/50 dark:border-indigo-800/50">
                            Final:{" "}
                            <span className="text-xs ml-0.5">{finalQty}</span>{" "}
                            <span className="opacity-70 ml-0.5">{internalUom}</span>
                          </div>
                        </div>
                      </div>

                      {/* Buy Qty */}
                      <div className="col-span-6 lg:col-span-1 space-y-1.5">
                        <label className="text-[10px] uppercase font-bold text-slate-500 tracking-tight">
                          Buy Qty
                        </label>
                        <Input
                          type="number"
                          value={item.qty}
                          onChange={(e) => {
                            const newDetails = [...editingTransaction.details];
                            const newQty = Number(e.target.value);
                            newDetails[idx].qty = newQty;

                            // Re-calculate based on type
                            if (newDetails[idx].conversion_type === "total") {
                              const total =
                                newDetails[idx].total_converted_qty || 0;
                              newDetails[idx].conversion_factor =
                                newQty > 0
                                  ? parseFloat((total / newQty).toFixed(4))
                                  : 0;
                            } else {
                              newDetails[idx].total_converted_qty = parseFloat(
                                (
                                  newQty * (newDetails[idx].conversion_factor || 1)
                                ).toFixed(2),
                              );
                            }

                            setEditingTransaction({
                              ...editingTransaction,
                              details: newDetails,
                            });
                          }}
                          className="h-10 rounded-lg bg-white dark:bg-slate-950 border-slate-200 focus:ring-indigo-500 px-2"
                        />
                      </div>

                      {/* Total Amount */}
                      <div className="col-span-6 lg:col-span-2 space-y-1.5">
                        <label className="text-[10px] uppercase font-bold text-slate-500 tracking-tight">
                          Amount (₹)
                        </label>
                        <Input
                          type="number"
                          value={item.rate}
                          onChange={(e) => {
                            const newDetails = [...editingTransaction.details];
                            newDetails[idx].rate = Number(e.target.value);
                            setEditingTransaction({
                              ...editingTransaction,
                              details: newDetails,
                            });
                          }}
                          className="h-10 rounded-lg bg-white dark:bg-slate-950 border-slate-200 focus:ring-indigo-500"
                        />
                      </div>

                      {/* Vendor UOM */}
                      <div className="col-span-6 lg:col-span-2 space-y-1.5">
                        <label className="text-[10px] uppercase font-bold text-slate-500 tracking-tight">
                          Vnd. UOM
                        </label>
                        <Input
                          type="text"
                          list="vendor-uom-suggestions"
                          value={item.vendor_uom || ""}
                          placeholder="Initials"
                          onChange={(e) => {
                            const newDetails = [...editingTransaction.details];
                            newDetails[idx].vendor_uom = e.target.value;
                            setEditingTransaction({
                              ...editingTransaction,
                              details: newDetails,
                            });
                          }}
                          className={`h-10 rounded-lg bg-white dark:bg-slate-950 border-slate-200 focus:ring-indigo-500 ${
                            !item.vendor_uom?.trim() ? "border-amber-400" : ""
                          }`}
                        />
                      </div>
                      <div className="col-span-12 lg:col-span-4 space-y-1.5">
                        <div className="flex items-center justify-between mb-1">
                          <label className="text-[10px] uppercase font-bold text-slate-500 tracking-tight">
                            Conversion
                          </label>
                          <div className="flex bg-slate-200 dark:bg-slate-800 p-0.5 rounded-md scale-90 origin-right">
                            <button
                              onClick={() => {
                                const newDetails = [...editingTransaction.details];
                                newDetails[idx].conversion_type = "ratio";
                                setEditingTransaction({
                                  ...editingTransaction,
                                  details: newDetails,
                                });
                              }}
                              className={`px-2 py-0.5 text-[9px] font-bold rounded transition-all ${
                                item.conversion_type === "ratio"
                                  ? "bg-white dark:bg-slate-700 text-indigo-600 shadow-sm"
                                  : "text-slate-500 hover:text-slate-700"
                              }`}
                            >
                              RATIO
                            </button>
                            <button
                              onClick={() => {
                                const newDetails = [...editingTransaction.details];
                                newDetails[idx].conversion_type = "total";
                                setEditingTransaction({
                                  ...editingTransaction,
                                  details: newDetails,
                                });
                              }}
                              className={`px-2 py-0.5 text-[9px] font-bold rounded transition-all ${
                                item.conversion_type === "total"
                                  ? "bg-white dark:bg-slate-700 text-indigo-600 shadow-sm"
                                  : "text-slate-500 hover:text-slate-700"
                              }`}
                            >
                              TOTAL QTY
                            </button>
                          </div>
                        </div>

                        {item.conversion_type === "ratio" ? (
                          <div className="space-y-1 animate-in fade-in slide-in-from-top-1 duration-200">
                            <Input
                              type="number"
                              value={item.conversion_factor || ""}
                              placeholder="Ratio (e.g. 1)"
                              onChange={(e) => {
                                const newDetails = [...editingTransaction.details];
                                const val = e.target.value
                                  ? Number(e.target.value)
                                  : 1;
                                newDetails[idx].conversion_factor = val;
                                newDetails[idx].total_converted_qty = parseFloat(
                                  (Number(item.qty || 0) * val).toFixed(2),
                                );
                                setEditingTransaction({
                                  ...editingTransaction,
                                  details: newDetails,
                                });
                              }}
                              className={`h-10 rounded-lg ${
                                !item.conversion_factor
                                  ? "bg-amber-50 dark:bg-amber-900/10 border-amber-300"
                                  : "bg-white dark:bg-slate-950 border-slate-200 focus:ring-indigo-500"
                              }`}
                            />
                            <p className="text-[9px] text-muted-foreground italic px-1">
                              1 {item.vendor_uom || "Unit"} ={" "}
                              {item.conversion_factor || 1} {internalUom}
                            </p>
                          </div>
                        ) : (
                          <div className="space-y-1 animate-in fade-in slide-in-from-top-1 duration-200">
                            <Input
                              type="number"
                              value={item.total_converted_qty || ""}
                              placeholder={`Total ${internalUom}`}
                              onChange={(e) => {
                                const newDetails = [...editingTransaction.details];
                                const total = e.target.value
                                  ? Number(e.target.value)
                                  : 0;
                                newDetails[idx].total_converted_qty = total;
                                const qty = Number(item.qty || 0);
                                newDetails[idx].conversion_factor =
                                  qty > 0
                                    ? parseFloat((total / qty).toFixed(4))
                                    : 0;
                                setEditingTransaction({
                                  ...editingTransaction,
                                  details: newDetails,
                                });
                              }}
                              className={`h-10 rounded-lg ${
                                !item.total_converted_qty
                                  ? "bg-amber-50 dark:bg-amber-900/10 border-amber-300"
                                  : "bg-white dark:bg-slate-950 border-slate-200 focus:ring-indigo-500"
                              }`}
                            />
                            <p className="text-[9px] text-muted-foreground italic px-1">
                              Total converted qty of {item.qty}{" "}
                              {item.vendor_uom || "units"} in {internalUom}
                            </p>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="flex justify-end pt-5 border-t">
                <Button
                  onClick={handleSaveTransactionEdit}
                  disabled={
                    (editingTransaction.is_provisional_vendor &&
                      !editingTransaction.vendor_id &&
                      !editingTransaction.new_vendor_name) ||
                    (!editingTransaction.is_provisional_vendor &&
                      !editingTransaction.vendor_id) ||
                    isSavingEdit ||
                    editingTransaction.details.some(
                      (item: any) =>
                        !item.vendor_uom?.trim() ||
                        !item.conversion_factor ||
                        Number(item.conversion_factor) <= 0,
                    )
                  }
                  className="bg-indigo-600 hover:bg-indigo-700 h-11 px-8 rounded-xl font-bold shadow-lg"
                >
                  {isSavingEdit ? (
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  ) : null}
                  Save & Mark Reviewed
                </Button>
              </div>

              <datalist id="vendor-uom-suggestions">
                {vendorUoms.map((u) => (
                  <option key={u} value={u} />
                ))}
              </datalist>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

export default withAuth(PurchaseListDetailPage, [1, 2, 4, 7, 10]);
