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
} from "lucide-react";
import { toast } from "sonner";
import { formatCustomDate } from "@/lib/utils";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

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
  const userRole = useStore((state) => state.user?.role);

  // Edit State
  const [isEditing, setIsEditing] = useState(false);
  const [editItems, setEditItems] = useState<any[]>([]);
  const [editMetadata, setEditMetadata] = useState({
    type: "",
    department: "",
    reason: "",
    location: "",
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

  useEffect(() => {
    fetchDetails();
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
      <div className="flex h-[80vh] items-center justify-center">
        <Loader2 className="h-10 w-10 animate-spin text-primary" />
      </div>
    );
  }

  if (!list) return null;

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
                Purchase List Details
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

                {list.status !== "PENDING" && (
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
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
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
                            onClick={() => imageUrl && setSelectedImage(imageUrl)}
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
                                item.image_url && setSelectedImage(item.image_url)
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
                            <span className="font-medium">{item.product_name}</span>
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

        {/* Transactions Info */}
        {!isEditing && list.status !== "PENDING" && (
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
                <th className="px-4 py-3 text-left font-bold border-r">SKU</th>
                <th className="px-4 py-3 text-left font-bold">Product Name</th>
                <th className="px-4 py-3 text-right font-bold w-24">Qty</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {list.items?.map((item: any) => (
                <tr key={item.id}>
                  <td className="px-4 py-3 font-mono border-r">{item.sku}</td>
                  <td className="px-4 py-3">{item.product_name}</td>
                  <td className="px-4 py-3 text-right font-bold">
                    {item.requested_qty}{" "}
                    <span className="text-[10px] font-normal text-gray-500">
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
    </>
  );
}

export default withAuth(PurchaseListDetailPage, [1, 2, 4, 7, 10]);
