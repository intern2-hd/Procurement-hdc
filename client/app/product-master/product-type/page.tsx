"use client";

import { useEffect, useMemo, useState, useCallback, useRef } from "react";
import { useRouter } from "next/navigation";
import useSearchStore from "@/stores/searchStore";
import useStore from "@/stores/authStore";
import { toast } from "sonner";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { DeleteConfirmationDialog } from "@/components/ui/confirm-delete";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/sticky-table";
import { Card, CardContent } from "@/components/ui/card";
import {
  MainProductTypeService,
  ProductCategoriesService,
  ProductSubCategoriesService,
  ProductSizesService,
  HsnCodesService,
  ProductClassificationsService,
  ProductTagsService,
  UsersService,
  ProcurementTypesService,
  ProductsService,
  ProductsImageService,
} from "@/middleware";
import {
  ProductBomingService,
  ProductBombingSku,
} from "@/middleware/services/product-master/ProductBomingService";
import { NpdProjectServices } from "@/middleware/services/product-master/NpdProjectServices";
import { NpdTicketServices } from "@/middleware/services/project-house/NpdTicketServices";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Pagination,
  PaginationContent,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from "@/components/ui/pagination";
import {
  ArrowLeft,
  Plus,
  Pencil,
  Loader2,
  PackageX,
  LayoutGrid,
  List,
  ChevronLeft,
  ChevronRight,
  Ticket,
} from "lucide-react";
import { ProductFormDialog } from "@/components/product-create-dialog";
import { ProductTable } from "@/components/product-table";
import { ProductCardGrid } from "@/components/product-card-grid";
import { PrintLabelDialog } from "@/components/print-label-dialog";
import BulkPrintLabelDialog from "@/components/BulkPrintLabelDialog";
import { VinculumHierarchyDialog } from "@/components/vinculum-hierarchy-dialog";
import { Combobox } from "@/components/ui/combobox";
import { Switch } from "@/components/ui/switch";
import { MultiSelect } from "@/components/ui/multi-select";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const PER_PAGE = 20;

// ─────────────────────────────────────────────────────────────
//  SECTION 1 – Type Cards Landing
// ─────────────────────────────────────────────────────────────
function TypeCardsView({
  types,
  loading,
  onSelectType,
  onCreateType,
  onEditType,
}: {
  types: any[];
  loading: boolean;
  onSelectType: (t: any) => void;
  onCreateType: () => void;
  onEditType: (t: any) => void;
}) {
  const searchTerm = useSearchStore((s) => s.searchTerm);
  const user = useStore((s) => s.user);
  const isRole7 = user?.role === 7;

  const filtered = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    if (!term) return types;
    return types.filter((t) => t.name?.toLowerCase().includes(term));
  }, [types, searchTerm]);

  if (loading) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
        {Array.from({ length: 4 }).map((_, i) => (
          <Card key={i} className="h-36">
            <CardContent className="p-6 space-y-3">
              <Skeleton className="h-5 w-3/4" />
              <Skeleton className="h-4 w-1/2" />
              <Skeleton className="h-3 w-full" />
            </CardContent>
          </Card>
        ))}
      </div>
    );
  }

  return (
    <div>
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-bold">Main Product Types</h1>
        {isRole7 && (
          <Button onClick={onCreateType}>
            <Plus className="mr-2 h-4 w-4" /> Create Product Type
          </Button>
        )}
      </div>

      {filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 text-muted-foreground gap-3">
          <PackageX className="h-10 w-10" />
          <p>No product types found.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
          {filtered.map((type) => (
            <Card
              key={type.id}
              className="cursor-pointer hover:shadow-lg hover:border-primary/50 transition-all group relative overflow-hidden"
              onClick={() => onSelectType(type)}
            >
              <div
                className={`absolute left-0 top-0 h-full w-1 rounded-l-lg ${
                  type.id === -1 ? "bg-rose-500" : "bg-primary"
                }`}
              />
              <CardContent className="p-5 pl-6">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex-1 min-w-0">
                    <h3 className="font-semibold text-base group-hover:text-primary transition-colors truncate">
                      {type.name}
                    </h3>
                    <div className="flex flex-wrap gap-1.5 mt-1">
                      <Badge variant="secondary" className="font-mono text-xs">
                        Prefix: {type.prefix_code || "—"}
                      </Badge>
                    </div>
                    {type.description && (
                      <p className="mt-2 text-xs text-muted-foreground line-clamp-2">
                        {type.description}
                      </p>
                    )}
                  </div>
                  {type.id !== -1 && isRole7 && (
                    <Button
                      variant="ghost"
                      size="icon"
                      className="shrink-0 opacity-0 group-hover:opacity-100 transition-opacity h-7 w-7"
                      onClick={(e) => {
                        e.stopPropagation();
                        onEditType(type);
                      }}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
//  SECTION 2 – Product List for a Selected Type
// ─────────────────────────────────────────────────────────────
function TypeProductsView({
  mainType,
  onBack,
  initialNpdTicketId,
  autoOpenCreate = false,
}: {
  mainType: any;
  onBack: () => void;
  initialNpdTicketId?: number | null;
  autoOpenCreate?: boolean;
}) {
  const router = useRouter();
  const validationToken = useStore((s) => s.validationToken);
  const globalSearch = useSearchStore((s) => s.searchTerm);

  const [products, setProducts] = useState<any[]>([]);
  const [isLoadingProducts, setIsLoadingProducts] = useState(true);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [hasPrev, setHasPrev] = useState(false);
  const [totalItems, setTotalItems] = useState(0);
  const [selectedProductType, setSelectedProductType] =
    useState<string>("Finished Goods");
  const [selectedCategoryIds, setSelectedCategoryIds] = useState<number[]>([]);
  const [selectedRmCategoryIds, setSelectedRmCategoryIds] = useState<number[]>([]);

  const [yearFilter, setYearFilter] = useState<number | null>(null);
  const [monthFilter, setMonthFilter] = useState<number | null>(null);
  const [isInitialized, setIsInitialized] = useState(false);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const savedPage = sessionStorage.getItem("typeViewPage");
      const savedType = sessionStorage.getItem("typeViewType");
      const savedYear = sessionStorage.getItem("typeViewYear");
      const savedMonth = sessionStorage.getItem("typeViewMonth");

      if (savedPage) setPage(parseInt(savedPage));
      if (savedType) setSelectedProductType(savedType);
      if (savedYear) setYearFilter(parseInt(savedYear));
      if (savedMonth) setMonthFilter(parseInt(savedMonth));

      setIsInitialized(true);
    }
  }, []);

  useEffect(() => {
    if (isInitialized && typeof window !== "undefined") {
      sessionStorage.setItem("typeViewPage", page.toString());
      sessionStorage.setItem("typeViewType", selectedProductType);

      if (yearFilter) sessionStorage.setItem("typeViewYear", yearFilter.toString());
      else sessionStorage.removeItem("typeViewYear");

      if (monthFilter)
        sessionStorage.setItem("typeViewMonth", monthFilter.toString());
      else sessionStorage.removeItem("typeViewMonth");
    }
  }, [page, selectedProductType, yearFilter, monthFilter, isInitialized]);

  // View mode: card or table
  const [viewMode, setViewMode] = useState<"card" | "table">("table");

  // Print label selection
  const [selectedProductIds, setSelectedProductIds] = useState<number[]>([]);
  const [showPrintLabelDialog, setShowPrintLabelDialog] = useState(false);
  const [showBulkPrintLabelDialog, setShowBulkPrintLabelDialog] = useState(false);
  const [showVinculumDialog, setShowVinculumDialog] = useState(false);
  const [initialVinculumTicketId, setInitialVinculumTicketId] = useState<number | null>(null);
  const [ticketSearchNumber, setTicketSearchNumber] = useState<string>("");
  const [isLoadingTicketSkus, setIsLoadingTicketSkus] = useState<boolean>(false);
  const [ticketLoadedProducts, setTicketLoadedProducts] = useState<{ id: number; sku: string; name: string }[]>([]);

  const handleToggleProductSelection = (id: number, checked: boolean) => {
    setSelectedProductIds((prev) =>
      checked ? [...prev, id] : prev.filter((x) => x !== id),
    );
  };

  const handleToggleAllSelection = (checked: boolean) => {
    if (checked) {
      const ids = products.map((p) => p.id).filter(Boolean);
      setSelectedProductIds((prev) => Array.from(new Set([...prev, ...ids])));
    } else {
      const pageIds = new Set(products.map((p) => p.id));
      setSelectedProductIds((prev) => prev.filter((id) => !pageIds.has(id)));
    }
  };

  const handleSelectByTicket = async () => {
    const tId = parseInt(ticketSearchNumber.trim());
    if (!tId || isNaN(tId)) {
      toast.error("Please enter a valid ticket number");
      return;
    }
    setIsLoadingTicketSkus(true);
    try {
      const res = await ProductsService.getProductsByTicket(tId);
      if (!res.products || res.products.length === 0) {
        toast.info(`No SKUs found for Ticket #${tId}`);
        return;
      }
      setTicketLoadedProducts(res.products);
      setSelectedProductIds(res.product_ids);
      setInitialVinculumTicketId(tId);
      setShowVinculumDialog(true);
      toast.success(
        `Selected ${res.products.length} SKUs from Ticket #${tId} (${res.project_name || ""})`
      );
    } catch (err: any) {
      console.error("Failed to select ticket SKUs", err);
      toast.error(err?.message || `Failed to find Ticket #${tId}`);
    } finally {
      setIsLoadingTicketSkus(false);
    }
  };

  const selectedProductsList = useMemo(() => {
    return selectedProductIds.map((id) => {
      const p =
        products.find((prod) => prod.id === id) ||
        ticketLoadedProducts.find((t) => t.id === id);
      return {
        id,
        sku: p?.sku || `ID-${id}`,
        name: p?.name || p?.sku || `SKU-${id}`,
      };
    });
  }, [selectedProductIds, products, ticketLoadedProducts]);
  const [createOpen, setCreateOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [imagePreviews, setImagePreviews] = useState<string[]>([]);
  const selectedImages = useRef<File[]>([]);

  // Dropdowns
  const [fabrics, setFabrics] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [subCategories, setSubCategories] = useState<any[]>([]);
  const [sizes, setSizes] = useState<any[]>([]);
  const [hsnCodes, setHsnCodes] = useState<any[]>([]);
  const [classification, setClassification] = useState<any[]>([]);
  const [tags, setTags] = useState<any[]>([]);
  const [allVendors, setAllVendors] = useState<any[]>([]);
  const [procurementTypes, setProcurementTypes] = useState<any[]>([]);
  const [rawMaterialCategories, setRawMaterialCategories] = useState<any[]>([]);
  const [npdProjects, setNpdProjects] = useState<any[]>([]);
  const [npdTickets, setNpdTickets] = useState<any[]>([]);

  // Bombing states
  const [bomingSkus, setBombingSkus] = useState<any[]>([]);
  const [isLoadingSkus, setIsLoadingSkus] = useState(false);
  const [bombingMessage, setBombingMessage] = useState<any>(null);
  const [bombingFormState, setBombingFormState] = useState<any>({
    selectedSkus: [],
    quantity: "",
    unitOfMeasure: "",
    bombingData: [],
  });

  const handleBombingFormChange = (field: string, value: any) => {
    setBombingFormState((p: any) => ({ ...p, [field]: value }));
  };

  // SKU generation
  const [isFetchingSku, setIsFetchingSku] = useState(false);

  const formFieldConfigs = [
    {
      name: "sku",
      label: "SKU (edit for variants)",
      type: "text",
      initialValue: "",
    },
    { name: "fnsku", label: "FNSKU(amazon)", type: "text", initialValue: null },
    { name: "is_kid", label: "Kid Product", type: "checkbox", initialValue: false },
    { name: "name", label: "Name", type: "text", initialValue: "" },
    { name: "description", label: "Description", type: "text", initialValue: "" },
    { name: "barcode", label: "EAN(barcode)", type: "text", initialValue: null },
    { name: "asin", label: "ASIN(Amazon)", type: "text", initialValue: null },
    {
      name: "blinkit_item_code",
      label: "Blinkit Item Code",
      type: "text",
      initialValue: null,
    },
    {
      name: "myntra_style_id",
      label: "Myntra Style Code",
      type: "text",
      initialValue: null,
    },
    {
      name: "nykaa_style_id",
      label: "Nykaa Style Code",
      type: "text",
      initialValue: null,
    },
    {
      name: "nykaa_fashion_style_id",
      label: "Nykaa Fashion Style Code",
      type: "text",
      initialValue: null,
    },
    { name: "color", label: "Color", type: "text", initialValue: "" },
    {
      name: "calculated_mrp",
      label: "Calculated MRP",
      type: "number",
      initialValue: 0,
    },
    { name: "mrp", label: "MRP", type: "number", initialValue: 0 },
    { name: "cop", label: "COP", type: "number", initialValue: 0 },
    {
      name: "landing_price",
      label: "Landing Price",
      type: "number",
      initialValue: 0,
    },
    { name: "cogs", label: "COGS", type: "number", initialValue: 0 },
    { name: "asp", label: "ASP", type: "number", initialValue: 0 },
    {
      name: "unit_of_measure",
      label: "Unit of Measure",
      type: "select",
      initialValue: "",
      options: ["Grms", "kg", "Mtr", "Nos", "PCS", "Set"],
    },
    { name: "material", label: "Material", type: "text", initialValue: "" },
    { name: "rm_type", label: "RM Type", type: "text", initialValue: null },
    { name: "rm_shape", label: "RM Shape", type: "text", initialValue: null },
    { name: "rm_bin", label: "RM Bin", type: "text", initialValue: null },
    { name: "weight", label: "Weight", type: "number", initialValue: 0 },
    { name: "height_dimension", label: "Height", type: "number", initialValue: 0 },
    { name: "width_dimension", label: "Width", type: "number", initialValue: 0 },
    { name: "length_dimension", label: "Length", type: "number", initialValue: 0 },
    { name: "remark", label: "Remark", type: "text", initialValue: "" },
    { name: "category", label: "Category", type: "number", initialValue: null },
    {
      name: "sub_category",
      label: "Sub Category",
      type: "number",
      initialValue: null,
    },
    {
      name: "rm_category_id",
      label: "RM Category",
      type: "number",
      initialValue: null,
    },
    { name: "size", label: "Size", type: "number", initialValue: null },
    { name: "hsn", label: "HSN Code", type: "number", initialValue: null },
    {
      name: "classification",
      label: "Classification",
      type: "number",
      initialValue: null,
    },
    { name: "tagIds", label: "Collections", type: "array", initialValue: [] },
    {
      name: "preferred_vendor_ids",
      label: "Preferred Vendors",
      type: "array",
      initialValue: [],
    },
    {
      name: "procurement_type_ids",
      label: "Procurement Types",
      type: "array",
      initialValue: [],
    },
    {
      name: "vendor_lead_time",
      label: "Vendor lead time",
      type: "number",
      initialValue: null,
    },
    { name: "moq", label: "MOQ", type: "number", initialValue: null },
    { name: "min_stock", label: "Min Stock", type: "number", initialValue: 5 },
    { name: "max_stock", label: "Max Stock", type: "number", initialValue: 10 },
    {
      name: "available_stock",
      label: "Available Stock",
      type: "number",
      initialValue: 0,
    },
    {
      name: "daily_run_rate",
      label: "Daily Run Rate (DRR)",
      type: "number",
      initialValue: 0,
    },
    { name: "status", label: "Status", type: "text", initialValue: null },
    { name: "value", label: "Value", type: "text", initialValue: "LOW" },
    {
      name: "utilization",
      label: "Utilization",
      type: "text",
      initialValue: "LOW",
    },
    {
      name: "min_batch_qty",
      label: "Min Batch Size (MFG)",
      type: "number",
      initialValue: null,
    },
    {
      name: "purchase_unit_rate",
      label: "Unit Rate",
      type: "number",
      initialValue: null,
    },
    {
      name: "purchase_gst_pct",
      label: "Unit Rate GST %",
      type: "number",
      initialValue: 18,
    },
    {
      name: "shipping_unit_rate",
      label: "Shipping Unit Rate",
      type: "number",
      initialValue: null,
    },
    {
      name: "shipping_gst_pct",
      label: "Shipping GST %",
      type: "number",
      initialValue: 18,
    },
    {
      name: "labor_unit_rate",
      label: "Labor Unit Rate",
      type: "number",
      initialValue: null,
    },
    {
      name: "labor_gst_pct",
      label: "Labor GST %",
      type: "number",
      initialValue: 18,
    },
  ];

  const initialFormState = formFieldConfigs.reduce((acc, f) => {
    (acc as any)[f.name] = f.initialValue;
    return acc;
  }, {} as any);

  const [formState, setFormState] = useState<any>({
    ...initialFormState,
    value: "LOW",
    utilization: "LOW",
    preferred_vendor_ids: [],
  });

  useEffect(() => {
    if (autoOpenCreate) {
      setCreateOpen(true);
    }
  }, [autoOpenCreate]);

  useEffect(() => {
    if (createOpen) {
      setFormState({
        ...initialFormState,
        type: "finished_goods",
        landing_price: 0,
        value: "LOW",
        utilization: "LOW",
        min_stock: 5,
        max_stock: 10,
        available_stock: 0,
        status: "active",
        npd_ticket_id: initialNpdTicketId || undefined,
        classification:
          classification.find((c) => c.name?.toLowerCase() === "normal")?.id ||
          null,
      });
      setImagePreviews([]);
      selectedImages.current = [];
      setBombingFormState({
        selectedSkus: [],
        quantity: "",
        unitOfMeasure: "",
        bombingData: [],
      });
      setBombingMessage(null);
    }
  }, [createOpen, classification]);

  useEffect(() => {
    if (createOpen) {
      setIsLoadingSkus(true);
      ProductBomingService.getBomingskus(formState.is_bundle)
        .then((res) => {
          setBombingSkus(res || []);
        })
        .catch((err) => {
          console.error("Failed to load SKUs in list page:", err);
        })
        .finally(() => {
          setIsLoadingSkus(false);
        });

      NpdProjectServices.getNpdProjectList()
        .then((res) => {
          setNpdProjects(res || []);
        })
        .catch((err) => {
          console.error("Failed to load NPD projects:", err);
        });

      NpdTicketServices.getAllNpdTickets()
        .then((res: any) => {
          const list = res?.data || res || [];
          const eligible = Array.isArray(list)
            ? list.filter(
                (t: any) =>
                  t.status === "In-Progress" ||
                  t.status === "Pending Approval" ||
                  (initialNpdTicketId && Number(t.id) === Number(initialNpdTicketId))
              )
            : [];
          setNpdTickets(eligible);
        })
        .catch((err: any) => {
          console.error("Failed to load NPD tickets:", err);
        });
    }
  }, [createOpen, formState.is_bundle]);

  const handleFormChange = (field: string, value: any) => {
    if (field === "is_bundle") {
      setFormState((p: any) => ({ ...p, [field]: Boolean(value) }));
      return;
    }

    if (
      [
        "purchase_unit_rate",
        "purchase_gst_pct",
        "shipping_unit_rate",
        "shipping_gst_pct",
        "labor_unit_rate",
        "labor_gst_pct",
      ].includes(field)
    ) {
      setFormState((p: any) => {
        const next = { ...p, [field]: value };
        const pur = parseFloat(String(next.purchase_unit_rate)) || 0;
        const purGst = Number(next.purchase_gst_pct) || 0;
        const shp = parseFloat(String(next.shipping_unit_rate)) || 0;
        const shpGst = Number(next.shipping_gst_pct) || 0;
        const lbr = parseFloat(String(next.labor_unit_rate)) || 0;
        const lbrGst = Number(next.labor_gst_pct) || 0;

        if (pur > 0 || shp > 0 || lbr > 0) {
          const cop = Math.round((pur + shp + lbr) * 100) / 100;
          const gstTotal =
            (pur * purGst) / 100 + (shp * shpGst) / 100 + (lbr * lbrGst) / 100;
          const landing = Math.round((cop + gstTotal) * 100) / 100;
          next.cop = cop;
          next.landing_price = landing;
        }
        return next;
      });
      return;
    }

    if (field === "cop") {
      const v = value === "" ? null : Number(value);
      setFormState((p: any) => ({ ...p, cop: v, landing_price: v }));
      return;
    }

    if (field === "type") {
      setFormState((p: any) => ({ ...p, type: value, category: null, sku: "" }));
      return;
    }

    if (field === "procurement_type_ids") {
      const selectedIds = value as number[];
      const procs = procurementTypes.filter((t) => selectedIds.includes(t.id));
      const hasBOM = procs.some((t) =>
        ["in-house", "job-work"].includes(t.name?.toLowerCase().trim()),
      );
      const classifName = hasBOM ? "bom" : "normal";
      const classifId =
        classification.find((c) => c.name?.toLowerCase().trim() === classifName)
          ?.id || null;

      setFormState((p: any) => ({
        ...p,
        procurement_type_ids: selectedIds,
        classification: classifId,
      }));
      return;
    }

    const fc = formFieldConfigs.find((c) => c.name === field);
    let v = value;
    if (fc?.type === "number") v = value === "" ? null : Number(value);
    setFormState((p: any) => ({ ...p, [field]: v }));
  };

  // Auto-fetch SKU when category, kid or size changes (for finished goods and packaging)
  useEffect(() => {
    if (formState.type !== "finished_goods" && formState.type !== "packaging") {
      return;
    }
    if (!formState.category || !mainType?.id || mainType.id === -1) {
      return;
    }
    setIsFetchingSku(true);
    MainProductTypeService.getNextSku(
      mainType.id,
      Number(formState.category),
      !!formState.is_kid,
      formState.size,
    )
      .then((res) => setFormState((p: any) => ({ ...p, sku: res.suggested_sku })))
      .catch(() => {})
      .finally(() => setIsFetchingSku(false));
  }, [
    formState.category,
    formState.is_kid,
    formState.size,
    mainType?.id,
    formState.type,
  ]);

  // Load subcategories when category changes
  useEffect(() => {
    if (formState.category) {
      ProductSubCategoriesService.postProductSubCategories(
        Number(formState.category),
      ).then((res) => {
        setSubCategories(res || []);
        setFormState((p: any) => ({ ...p, sub_category: null }));
      });
    } else {
      setSubCategories([]);
    }
  }, [formState.category]);

  const loadDropdowns = useCallback(async () => {
    try {
      const [cats, rmCats, szs, hsn, cls, tagsRes, vendors, procs] =
        await Promise.all([
          ProductCategoriesService.getProductCategories(),
          ProductCategoriesService.getRawMaterialCategories(),
          ProductSizesService.getSizes(),
          HsnCodesService.getCodes(),
          ProductClassificationsService.getClassifications(),
          ProductTagsService.getProductTags(),
          UsersService.getAllVendors(),
          ProcurementTypesService.getProcurementTypes(),
        ]);
      setCategories(cats || []);
      setRawMaterialCategories(rmCats || []);
      setSizes(szs || []);
      setHsnCodes(hsn || []);
      setClassification(cls || []);
      setAllVendors(vendors || []);
      setProcurementTypes(procs || []);
      if (tagsRes?.tags) setTags(tagsRes.tags);
    } catch (e) {
      console.error("Dropdown load failed", e);
    }
  }, []);

  useEffect(() => {
    loadDropdowns();
  }, []);

  const loadProducts = useCallback(
    async (
      pageNum = 1,
      productType = selectedProductType,
      categoryIds = selectedCategoryIds,
      rmCategoryIds = selectedRmCategoryIds,
      year = yearFilter,
      month = monthFilter,
    ) => {
      setIsLoadingProducts(true);
      const valid = await validationToken();
      if (!valid) {
        router.push("/auth/login");
        return;
      }
      try {
        const typeFilter = productType === "all" ? null : productType;
        const res = await ProductsService.getProducts(
          pageNum,
          PER_PAGE,
          globalSearch.trim(),
          mainType.id,
          typeFilter,
          categoryIds,
          rmCategoryIds,
          null, // isApproved
          null, // approvalStage
          year,
          month,
        );
        setProducts(res?.products ?? []);
        setHasMore(res?.pagination?.has_next ?? false);
        setHasPrev(res?.pagination?.has_prev ?? false);
        setTotalItems(res?.pagination?.total_items ?? 0);
        setTotalPages(res?.pagination?.total_pages ?? 1);
        setPage(pageNum);
      } catch (err: any) {
        if (err?.status !== 204) toast.error("Failed to load products");
        setProducts([]);
        setHasMore(false);
        setHasPrev(false);
        setTotalPages(1);
      } finally {
        setIsLoadingProducts(false);
      }
    },
    [
      mainType.id,
      globalSearch,
      validationToken,
      router,
      selectedProductType,
      selectedCategoryIds,
      selectedRmCategoryIds,
      yearFilter,
      monthFilter,
    ],
  );

  useEffect(() => {
    if (!isInitialized) return;
    loadProducts(
      1,
      selectedProductType,
      selectedCategoryIds,
      selectedRmCategoryIds,
      yearFilter,
      monthFilter,
    );
  }, [
    mainType.id,
    globalSearch,
    selectedProductType,
    selectedCategoryIds,
    selectedRmCategoryIds,
    yearFilter,
    monthFilter,
    isInitialized,
  ]);

  const handleImageChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files) return;
    const arr = Array.from(files).slice(0, 5);
    selectedImages.current = arr;
    setImagePreviews(arr.map((f) => URL.createObjectURL(f)));
    e.target.value = "";
  };

  const handleSaveProduct = async () => {
    if (formState.type !== "raw_material" && !formState.category)
      return toast.error("Please select a category");
    if (formState.type === "raw_material" && !formState.rm_category_id)
      return toast.error("Please select an RM category");
    if (!formState.cop && formState.cop !== 0)
      return toast.error("COP is required");
    if (!selectedImages.current || selectedImages.current.length === 0) {
      return toast.error("At least one product image is required.");
    }

    const isBundle = formState.is_bundle === true;
    const hasComponents = bombingFormState.bombingData?.length > 0;

    const selectedProcurementIds = formState.procurement_type_ids || [];
    const selectedProcs = (procurementTypes || []).filter((t: any) =>
      selectedProcurementIds.includes(t.id),
    );
    const isInHouseOrJobWork = selectedProcs.some((t: any) =>
      t.name ? ["in-house", "job-work"].includes(t.name.toLowerCase()) : false,
    );

    if (isInHouseOrJobWork && !hasComponents) {
      return toast.error(
        "BOM components are required for In-House or Job Work products.",
      );
    }

    if (hasComponents) {
      const invalidComponent = bombingFormState.bombingData.find(
        (item: any) => !item.quantity || Number(item.quantity) <= 0,
      );
      if (invalidComponent) {
        return toast.error(
          `BOM component quantity for SKU ${invalidComponent.sku} must be greater than 0.`,
        );
      }
    }

    if (isBundle && !hasComponents) {
      toast.error(
        "Product is marked as a Bundle but has no components (BOM). Please add components.",
      );
      return;
    }

    if (
      formState.type === "packaging" &&
      (!formState.purchase_unit_rate || Number(formState.purchase_unit_rate) <= 0)
    ) {
      toast.error("Unit Rate is required for Packaging");
      return;
    }

    setIsSubmitting(true);
    try {
      const payload = {
        ...formState,
        main_product_type_id: mainType.id === -1 ? null : mainType.id,
        purchase_unit_rate: formState.purchase_unit_rate
          ? Number(formState.purchase_unit_rate)
          : undefined,
        purchase_gst_pct:
          formState.purchase_gst_pct !== undefined
            ? Number(formState.purchase_gst_pct)
            : 18,
        shipping_unit_rate: formState.shipping_unit_rate
          ? Number(formState.shipping_unit_rate)
          : 0,
        shipping_gst_pct:
          formState.shipping_gst_pct !== undefined
            ? Number(formState.shipping_gst_pct)
            : 18,
        labor_unit_rate: formState.labor_unit_rate
          ? Number(formState.labor_unit_rate)
          : 0,
        labor_gst_pct:
          formState.labor_gst_pct !== undefined
            ? Number(formState.labor_gst_pct)
            : 18,
      };
      const newProduct = await ProductsService.postProductCreateFullTransaction(
        payload,
        bombingFormState.bombingData || [],
        selectedImages.current || [],
      );
      const newProductId = newProduct.id;

      let successMessage = `Product ${formState.sku} created!`;
      if (
        bombingFormState.bombingData?.length > 0 ||
        selectedImages.current.length > 0
      ) {
        successMessage = `Product ${formState.sku}, BOM data, and images created successfully!`;
      }

      toast.success(successMessage);
      setCreateOpen(false);
      setFormState({
        ...initialFormState,
        value: "LOW",
        utilization: "LOW",
        preferred_vendor_ids: [],
      });
      setBombingFormState({ bombingData: [], selectedSkus: [] });
      selectedImages.current = [];
      setImagePreviews([]);
      loadProducts(1, selectedProductType);
    } catch (err: any) {
      toast.error(
        err?.body?.data?.message ||
          err?.body?.message ||
          err?.message ||
          "Failed to create product",
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div>
      {/* ── Header row ── */}
      <div className="mb-4 flex flex-col md:flex-row md:items-center md:justify-between gap-3 sticky top-16 z-40 py-2 bg-background">
        {/* Left: back + title */}
        <div className="flex items-center gap-3">
          <Button variant="outline" size="sm" onClick={onBack}>
            <ArrowLeft className="mr-1.5 h-4 w-4" /> Back
          </Button>
          <div>
            <h1 className="text-xl font-bold leading-tight">
              {mainType.name} Products
            </h1>
            <p className="text-xs text-muted-foreground font-mono">
              Prefix: {mainType.prefix_code || "—"} · {totalItems} product
              {totalItems !== 1 ? "s" : ""}
            </p>
          </div>
          {/* View toggle */}
          <div className="flex items-center space-x-2 ml-4">
            <LayoutGrid
              size={16}
              className={
                viewMode === "card" ? "text-primary" : "text-muted-foreground"
              }
            />
            <Switch
              checked={viewMode === "table"}
              onCheckedChange={(c) => setViewMode(c ? "table" : "card")}
            />
            <List
              size={16}
              className={
                viewMode === "table" ? "text-primary" : "text-muted-foreground"
              }
            />
          </div>
        </div>

        {/* Right: action buttons */}
        <div className="flex items-center gap-2 flex-wrap">
          {isFetchingSku && (
            <span className="text-xs text-muted-foreground flex items-center gap-1">
              <Loader2 className="animate-spin h-3 w-3" /> Generating SKU…
            </span>
          )}
          {selectedProductIds.length > 0 && (
            <Button variant="outline" onClick={() => setShowPrintLabelDialog(true)}>
              Print Label ({selectedProductIds.length})
            </Button>
          )}
          {selectedProductIds.length > 0 ? (
            <Button
              variant="outline"
              className="border-indigo-500 text-indigo-600 hover:bg-indigo-50 hover:text-indigo-700 dark:border-indigo-700 dark:text-indigo-500"
              onClick={() => setShowVinculumDialog(true)}
            >
              Download for Vinculum Generation ({selectedProductIds.length})
            </Button>
          ) : (
            (mainType?.id === 7 ||
              mainType?.name?.toLowerCase().includes("sample")) && (
              <Button
                variant="outline"
                className="border-indigo-500 text-indigo-600 hover:bg-indigo-50 hover:text-indigo-700 dark:border-indigo-700 dark:text-indigo-500"
                onClick={() => {
                  const pageIds = products.map((p) => p.id).filter(Boolean);
                  if (pageIds.length === 0) {
                    toast.info("No sample products available to export.");
                    return;
                  }
                  setSelectedProductIds(pageIds);
                  setShowVinculumDialog(true);
                }}
              >
                Download for Vinculum Generation
              </Button>
            )
          )}
          {/* Quick Ticket SKUs Selector */}
          <div className="flex items-center gap-1.5 bg-muted/40 p-1 rounded-md border border-indigo-200 dark:border-indigo-900">
            <Ticket className="h-4 w-4 text-indigo-600 dark:text-indigo-400 ml-1 shrink-0" />
            <Input
              type="number"
              placeholder="Ticket # (e.g. 3595)"
              value={ticketSearchNumber}
              onChange={(e) => setTicketSearchNumber(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleSelectByTicket();
              }}
              className="h-8 w-32 text-xs"
            />
            <Button
              variant="outline"
              size="sm"
              onClick={handleSelectByTicket}
              disabled={isLoadingTicketSkus || !ticketSearchNumber}
              className="h-8 text-xs border-indigo-500 text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-950 font-medium whitespace-nowrap"
            >
              {isLoadingTicketSkus ? (
                <Loader2 className="h-3 w-3 animate-spin mr-1" />
              ) : null}
              Select Ticket SKUs
            </Button>
          </div>

          <Button
            variant="outline"
            onClick={() => setShowBulkPrintLabelDialog(true)}
          >
            Bulk Print Label
          </Button>
          <ProductFormDialog
            open={createOpen}
            setOpen={(val) => {
              setCreateOpen(val);
              if (!val) {
                setFormState({
                  ...initialFormState,
                  value: "LOW",
                  utilization: "LOW",
                  preferred_vendor_ids: [],
                });
                setBombingFormState({ bombingData: [], selectedSkus: [] });
                selectedImages.current = [];
                setImagePreviews([]);
              }
            }}
            formState={formState}
            handleFormChange={handleFormChange}
            handleImageChange={handleImageChange}
            handleSave={handleSaveProduct}
            imagePreviews={imagePreviews}
            fabrics={fabrics}
            setFabrics={setFabrics}
            categories={categories}
            rawMaterialCategories={rawMaterialCategories}
            subCategories={subCategories}
            sizes={sizes}
            hsnCodes={hsnCodes}
            classification={classification}
            fields={formFieldConfigs.filter((f) => {
              if (
                ["rm_type", "rm_shape", "rm_bin"].includes(f.name) &&
                formState.type !== "raw_material"
              )
                return false;
              if (
                [
                  "is_kid",
                  "category",
                  "sub_category",
                  "rm_category_id",
                  "size",
                  "hsn",
                  "classification",
                  "tagIds",
                  "preferred_vendor_ids",
                  "procurement_type_ids",
                  "min_batch_qty",
                  "remark",
                  "status",
                  "value",
                  "utilization",
                  "min_stock",
                  "max_stock",
                  "available_stock",
                ].includes(f.name)
              )
                return false;
              return true;
            })}
            isSubmitting={isSubmitting}
            handleBombingFormChange={handleBombingFormChange}
            handleBomingSkuChange={() => {}}
            bombingFormState={bombingFormState}
            bomingSkus={bomingSkus}
            isLoadingSkus={isLoadingSkus}
            bombingMessage={bombingMessage}
            allVendors={allVendors}
            procurementTypes={procurementTypes}
            hideTrigger={mainType.id === -1}
            mainType={mainType}
            npdProjects={npdProjects}
            npdTickets={npdTickets}
          />
        </div>
      </div>

      {/* ── Product type filter + Category filter ── */}
      <div className="mb-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <Tabs
          value={selectedProductType}
          onValueChange={(val) => {
            setSelectedProductType(val);
            setSelectedCategoryIds([]);
            setSelectedRmCategoryIds([]);
            setPage(1);
          }}
        >
          <TabsList className="bg-muted/50 p-1">
            <TabsTrigger value="Finished Goods" className="px-4">
              Finished Goods
            </TabsTrigger>
            <TabsTrigger value="Raw Material" className="px-4">
              Raw Material
            </TabsTrigger>
            <TabsTrigger value="Packaging" className="px-4">
              Packaging
            </TabsTrigger>
            <TabsTrigger value="Semi Finished" className="px-4">
              Semi Finished
            </TabsTrigger>
            <TabsTrigger value="none" className="px-4 text-rose-500">
              No Type
            </TabsTrigger>
          </TabsList>
        </Tabs>

        <div className="flex flex-col md:flex-row gap-4 w-full md:w-auto">
          {(selectedProductType === "Finished Goods" ||
            selectedProductType === "Packaging" ||
            selectedProductType === "Semi Finished" ||
            selectedProductType === "none") && (
            <div className="w-full md:w-64">
              <MultiSelect
                placeholder="Filter Categories"
                options={[
                  { label: "No Category", value: "-1" },
                  ...categories
                    .filter((c: any) => {
                      if (selectedProductType === "Packaging")
                        return c.type === "packaging";
                      if (
                        selectedProductType === "Finished Goods" ||
                        selectedProductType === "Semi Finished"
                      )
                        return c.type === "finished_goods" || !c.type;
                      return true;
                    })
                    .map((c: any) => ({
                      label: c.name || c.code || "Unnamed Category",
                      value: String(c.id),
                    })),
                ]}
                selected={[
                  ...(selectedCategoryIds.includes(-1)
                    ? [{ label: "No Category", value: "-1" }]
                    : []),
                  ...categories
                    .filter((c) => selectedCategoryIds.includes(c.id))
                    .map((c) => ({
                      label: c.name || c.code || "Unnamed Category",
                      value: String(c.id),
                    })),
                ]}
                onChange={(values) => {
                  setSelectedCategoryIds(values.map((v) => Number(v.value)));
                  setPage(1);
                }}
              />
            </div>
          )}

          {(selectedProductType === "Raw Material" ||
            selectedProductType === "none") && (
            <div className="w-full md:w-64">
              <MultiSelect
                placeholder="Filter RM Categories"
                options={[
                  { label: "No RM Category", value: "-1" },
                  ...rawMaterialCategories.map((c) => ({
                    label: c.name || c.code || "Unnamed Category",
                    value: String(c.id),
                  })),
                ]}
                selected={[
                  ...(selectedRmCategoryIds.includes(-1)
                    ? [{ label: "No RM Category", value: "-1" }]
                    : []),
                  ...rawMaterialCategories
                    .filter((c) => selectedRmCategoryIds.includes(c.id))
                    .map((c) => ({
                      label: c.name || c.code || "Unnamed Category",
                      value: String(c.id),
                    })),
                ]}
                onChange={(values) => {
                  setSelectedRmCategoryIds(values.map((v) => Number(v.value)));
                  setPage(1);
                }}
              />
            </div>
          )}

          <div className="flex gap-4 w-full md:w-auto">
            <Select
              value={yearFilter ? yearFilter.toString() : "all"}
              onValueChange={(val) => {
                const newYear = val === "all" ? null : parseInt(val);
                setYearFilter(newYear);
                setPage(1);
              }}
            >
              <SelectTrigger className="w-32">
                <SelectValue placeholder="Year" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Any Year</SelectItem>
                <SelectItem value="2026">2026</SelectItem>
                <SelectItem value="2025">2025</SelectItem>
                <SelectItem value="2024">2024</SelectItem>
                <SelectItem value="2023">2023</SelectItem>
              </SelectContent>
            </Select>

            <Select
              value={monthFilter ? monthFilter.toString() : "all"}
              onValueChange={(val) => {
                const newMonth = val === "all" ? null : parseInt(val);
                setMonthFilter(newMonth);
                setPage(1);
              }}
            >
              <SelectTrigger className="w-40">
                <SelectValue placeholder="Month" />
              </SelectTrigger>
              <SelectContent className="max-h-60 overflow-y-auto">
                <SelectItem value="all">Any Month</SelectItem>
                <SelectItem value="1">January</SelectItem>
                <SelectItem value="2">February</SelectItem>
                <SelectItem value="3">March</SelectItem>
                <SelectItem value="4">April</SelectItem>
                <SelectItem value="5">May</SelectItem>
                <SelectItem value="6">June</SelectItem>
                <SelectItem value="7">July</SelectItem>
                <SelectItem value="8">August</SelectItem>
                <SelectItem value="9">September</SelectItem>
                <SelectItem value="10">October</SelectItem>
                <SelectItem value="11">November</SelectItem>
                <SelectItem value="12">December</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      </div>

      {/* ── Product list area ── */}
      <div className="relative min-h-[400px]">
        {isLoadingProducts && (
          <div className="absolute inset-0 z-50 flex items-center justify-center bg-background/40 dark:bg-black/50 backdrop-blur-[4px] transition-all rounded-xl">
            <div className="flex flex-col items-center gap-3 bg-white/90 dark:bg-zinc-900/90 p-6 rounded-2xl shadow-2xl border border-zinc-200/50 dark:border-zinc-800/50 backdrop-blur-md">
              <Loader2 className="h-10 w-10 animate-spin text-primary" />
              <p className="text-sm font-semibold text-primary animate-pulse">
                Fetching products...
              </p>
            </div>
          </div>
        )}

        {isLoadingProducts && products.length === 0 ? (
          <div className="space-y-4">
            {Array.from({ length: 8 }).map((_, i) => (
              <Skeleton key={i} className="h-16 w-full rounded-lg" />
            ))}
          </div>
        ) : products.length === 0 && !isLoadingProducts ? (
          <div className="flex flex-col items-center justify-center py-20 bg-muted/20 rounded-xl border-2 border-dashed">
            <PackageX className="h-12 w-12 text-muted-foreground mb-4" />
            <p className="text-lg font-medium text-muted-foreground">
              No products found for this selection.
            </p>
          </div>
        ) : viewMode === "card" ? (
          <ProductCardGrid
            products={products}
            isLoading={isLoadingProducts}
            onViewProduct={(id) => router.push(`/product-master/products/${id}`)}
            getImageUrl={(path) => path}
          />
        ) : (
          <ProductTable
            products={products}
            categories={categories}
            sub_category={subCategories}
            sizes={sizes}
            hsn_code={hsnCodes}
            selectedProductIds={selectedProductIds}
            onViewProduct={(id) => router.push(`/product-master/products/${id}`)}
            onToggleProductSelection={handleToggleProductSelection}
            onToggleAllSelection={handleToggleAllSelection}
            hasMore={false}
            onLoadMore={() => {}} // Disabled for manual pagination
            isLoading={isLoadingProducts}
          />
        )}
      </div>

      {/* ── Pagination ── */}
      {!isLoadingProducts && totalPages > 1 && (
        <div className="mt-8 flex items-center justify-between border-t pt-6 pb-10">
          <p className="text-sm text-muted-foreground">
            Showing <span className="font-medium">{(page - 1) * PER_PAGE + 1}</span>{" "}
            to{" "}
            <span className="font-medium">
              {Math.min(page * PER_PAGE, totalItems)}
            </span>{" "}
            of <span className="font-medium">{totalItems}</span> results
          </p>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => loadProducts(page - 1)}
              disabled={!hasPrev}
              className="h-9 px-4"
            >
              <ChevronLeft className="mr-2 h-4 w-4" /> Previous
            </Button>

            <div className="flex items-center gap-1">
              {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                let pageNum;
                if (totalPages <= 5) {
                  pageNum = i + 1;
                } else if (page <= 3) {
                  pageNum = i + 1;
                } else if (page >= totalPages - 2) {
                  pageNum = totalPages - 4 + i;
                } else {
                  pageNum = page - 2 + i;
                }

                return (
                  <Button
                    key={pageNum}
                    variant={page === pageNum ? "default" : "outline"}
                    size="sm"
                    onClick={() => loadProducts(pageNum)}
                    className="h-9 w-9 p-0"
                  >
                    {pageNum}
                  </Button>
                );
              })}
            </div>

            <Button
              variant="outline"
              size="sm"
              onClick={() => loadProducts(page + 1)}
              disabled={!hasMore}
              className="h-9 px-4"
            >
              Next <ChevronRight className="ml-2 h-4 w-4" />
            </Button>
          </div>
        </div>
      )}

      {/* Print Label dialogs */}
      <Dialog open={showPrintLabelDialog} onOpenChange={setShowPrintLabelDialog}>
        <DialogContent
          aria-describedby="print-label-dialog"
          className="max-w-full sm:max-w-[95vw] md:max-w-7xl p-0 h-[90vh] md:h-auto"
        >
          <PrintLabelDialog
            selectedIds={selectedProductIds}
            setSelectedIds={setSelectedProductIds}
            onclose={() => setShowPrintLabelDialog(false)}
          />
        </DialogContent>
      </Dialog>

      <Dialog
        open={showBulkPrintLabelDialog}
        onOpenChange={setShowBulkPrintLabelDialog}
      >
        <DialogContent
          aria-describedby="bulk-print-label-dialog"
          className="max-w-full sm:max-w-[95vw] md:max-w-5xl p-0 h-[90vh] md:h-auto"
        >
          <BulkPrintLabelDialog
            onClose={() => setShowBulkPrintLabelDialog(false)}
          />
        </DialogContent>
      </Dialog>

      <VinculumHierarchyDialog
        open={showVinculumDialog}
        setOpen={(open) => {
          setShowVinculumDialog(open);
          if (!open) setInitialVinculumTicketId(null);
        }}
        selectedProducts={selectedProductsList}
        initialTicketId={initialVinculumTicketId}
        onDownloadSuccess={() => {
          setSelectedProductIds([]);
          setInitialVinculumTicketId(null);
          loadProducts(page);
        }}
      />
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
//  SECTION 3 – Type Create / Edit Dialog
// ─────────────────────────────────────────────────────────────
function TypeDialog({
  open,
  onOpenChange,
  editingType,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  editingType: any | null;
  onSaved: () => void;
}) {
  const [name, setName] = useState("");
  const [prefixCode, setPrefixCode] = useState("");
  const [description, setDescription] = useState("");
  const [requiresHyphen, setRequiresHyphen] = useState(true);
  const [requiresBarcode, setRequiresBarcode] = useState(true);
  const [isFinishedGoodNeedApproval, setIsFinishedGoodNeedApproval] =
    useState(true);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setName(editingType?.name ?? "");
      setPrefixCode(editingType?.prefix_code ?? "");
      setDescription(editingType?.description ?? "");
      setRequiresHyphen(editingType?.requires_hyphen ?? true);
      setRequiresBarcode(editingType?.requires_barcode ?? true);
      setIsFinishedGoodNeedApproval(
        editingType?.is_finished_good_need_approval ?? true,
      );
    }
  }, [open, editingType]);

  const handleSave = async () => {
    if (!name.trim()) return toast.error("Name is required");
    setSaving(true);
    try {
      if (editingType) {
        await MainProductTypeService.edit(
          editingType.id,
          name,
          prefixCode,
          description,
          requiresHyphen,
          requiresBarcode,
          isFinishedGoodNeedApproval,
        );
        toast.success("Product Type updated");
      } else {
        await MainProductTypeService.create({
          name,
          prefix_code: prefixCode,
          description,
          requires_hyphen: requiresHyphen,
          requires_barcode: requiresBarcode,
          is_finished_good_need_approval: isFinishedGoodNeedApproval,
        });
        toast.success("Product Type created");
      }
      onOpenChange(false);
      onSaved();
    } catch (err) {
      toast.error("Failed to save product type");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!editingType) return;
    try {
      await MainProductTypeService.delete(editingType.id);
      toast.success("Product Type deleted");
      onOpenChange(false);
      onSaved();
    } catch (err: any) {
      toast.error(`${err}`);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent aria-describedby="">
        <DialogHeader>
          <DialogTitle>
            {editingType ? "Edit Product Type" : "Create New Product Type"}
          </DialogTitle>
        </DialogHeader>

        <div className="grid gap-4 py-4">
          <div className="grid grid-cols-4 items-center gap-4">
            <Label htmlFor="type-name" className="text-right">
              Name
            </Label>
            <Input
              id="type-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="col-span-3"
            />
          </div>
          <div className="grid grid-cols-4 items-center gap-4">
            <Label htmlFor="prefix-code" className="text-right">
              Prefix Code
            </Label>
            <Input
              id="prefix-code"
              value={prefixCode}
              onChange={(e) => setPrefixCode(e.target.value.toUpperCase())}
              maxLength={10}
              className="col-span-3 font-mono"
              placeholder="e.g. SAM"
            />
          </div>
          <div className="grid grid-cols-4 items-start gap-4">
            <Label htmlFor="type-description" className="mt-2 text-right">
              Description
            </Label>
            <Textarea
              id="type-description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="col-span-3"
              rows={3}
            />
          </div>
          <div className="grid grid-cols-4 items-center gap-4">
            <Label htmlFor="requires-hyphen" className="text-right">
              Hyphen Required
            </Label>
            <div className="col-span-3 flex items-center gap-2">
              <Switch
                id="requires-hyphen"
                checked={requiresHyphen}
                onCheckedChange={setRequiresHyphen}
              />
              <span className="text-xs text-muted-foreground">
                Include a hyphen before sequence number in SKUs (e.g. SAM-0001)
              </span>
            </div>
          </div>
          <div className="grid grid-cols-4 items-center gap-4">
            <Label htmlFor="requires-barcode" className="text-right">
              Barcode Required
            </Label>
            <div className="col-span-3 flex items-center gap-2">
              <Switch
                id="requires-barcode"
                checked={requiresBarcode}
                onCheckedChange={setRequiresBarcode}
              />
              <span className="text-xs text-muted-foreground">
                Require EAN/barcode when creating/editing products of this type
              </span>
            </div>
          </div>
          <div className="grid grid-cols-4 items-center gap-4">
            <Label htmlFor="need-approval" className="text-right">
              Approval Required
            </Label>
            <div className="col-span-3 flex items-center gap-2">
              <Switch
                id="need-approval"
                checked={isFinishedGoodNeedApproval}
                onCheckedChange={setIsFinishedGoodNeedApproval}
              />
              <span className="text-xs text-muted-foreground">
                Finished Goods of this type require approval flow (otherwise,
                auto-approves)
              </span>
            </div>
          </div>

          <div className="mt-4 flex justify-end gap-2">
            {editingType && (
              <DeleteConfirmationDialog
                open={deleteOpen}
                onOpenChange={setDeleteOpen}
                onConfirm={handleDelete}
                itemName={editingType.name}
                strict
                confirmPhrase="delete type permanently"
              />
            )}
            <Button size="sm" onClick={handleSave} disabled={saving}>
              {saving ? <Loader2 className="animate-spin mr-2 h-4 w-4" /> : null}
              Save
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ─────────────────────────────────────────────────────────────
//  ROOT PAGE
// ─────────────────────────────────────────────────────────────
export default function ProductTypePage() {
  const router = useRouter();
  const validationToken = useStore((s) => s.validationToken);

  const [types, setTypes] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedType, setSelectedType] = useState<any | null>(null);
  const [urlNpdTicketId, setUrlNpdTicketId] = useState<number | null>(null);
  const [urlAutoCreate, setUrlAutoCreate] = useState(false);

  // Dialog state
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingType, setEditingType] = useState<any | null>(null);

  const loadTypes = async () => {
    setLoading(true);
    const valid = await validationToken();
    if (!valid) {
      router.push("/auth/login");
      return;
    }
    try {
      const res: any = await MainProductTypeService.getAll();
      const loadedTypes = [
        ...res,
        {
          id: -1,
          name: "Not Assigned",
          prefix_code: "N/A",
          description: "Products with no assigned main type",
        },
      ];
      setTypes(loadedTypes);

      if (typeof window !== "undefined") {
        const params = new URLSearchParams(window.location.search);
        const typeIdParam = params.get("type_id");
        const typeNameParam = params.get("type");
        const npdTicketParam = params.get("npd_ticket_id");
        const createParam = params.get("create");

        if (npdTicketParam && !Number.isNaN(Number(npdTicketParam))) {
          setUrlNpdTicketId(Number(npdTicketParam));
        }
        if (createParam === "1" || createParam === "true") {
          setUrlAutoCreate(true);
        }
        if (typeIdParam || typeNameParam) {
          const matched = loadedTypes.find((t: any) => {
            if (typeIdParam && Number(t.id) === Number(typeIdParam)) return true;
            if (
              typeNameParam &&
              String(t.name || "").toLowerCase().includes(typeNameParam.toLowerCase())
            ) {
              return true;
            }
            return false;
          });
          if (matched) {
            setSelectedType(matched);
          }
        }
      }
    } catch {
      toast.error("Failed to fetch product types");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadTypes();
  }, []);

  const openCreateDialog = () => {
    setEditingType(null);
    setDialogOpen(true);
  };

  const openEditDialog = (t: any) => {
    setEditingType(t);
    setDialogOpen(true);
  };

  return (
    <div className="flex min-h-screen flex-col">
      <main className="container flex-1 py-8">
        {selectedType ? (
          <TypeProductsView
            mainType={selectedType}
            onBack={() => setSelectedType(null)}
            initialNpdTicketId={urlNpdTicketId}
            autoOpenCreate={urlAutoCreate}
          />
        ) : (
          <TypeCardsView
            types={types}
            loading={loading}
            onSelectType={setSelectedType}
            onCreateType={openCreateDialog}
            onEditType={openEditDialog}
          />
        )}
      </main>

      <TypeDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        editingType={editingType}
        onSaved={loadTypes}
      />
    </div>
  );
}
