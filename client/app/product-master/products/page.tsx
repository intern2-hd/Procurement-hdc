"use client";

import { useEffect, useState, useRef, useCallback } from "react";
import { notFound, useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter } from "@/components/ui/card";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import {
  PackageX,
  LayoutGrid,
  List,
  ChevronLeft,
  ChevronRight,
  Loader2,
} from "lucide-react";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { withAuth } from "@/components/auth/withAuth";
import { PrintLabelDialog } from "@/components/print-label-dialog";
import {
  ProductsService,
  ProductCategoriesService,
  ProductSubCategoriesService,
  ProductSizesService,
  HsnCodesService,
  ProductsImageService,
  ProductClassificationsService,
  ProductTagsService,
  UsersService,
  ProcurementTypesService,
} from "@/middleware";
import { User } from "@/middleware/models/User";

import { UploadFileDialog } from "@/components/ui/bulk-upload";
import { Product } from "@/middleware/models/product-master/Product";
import { ProductSubCategory } from "@/middleware/models/product-master/ProductSubCategory";
import { ProductSize } from "@/middleware/models/product-master/ProductSize";
import { ProductClassification } from "@/middleware/models/product-master/ProductClassification";
import { ProductCategory } from "@/middleware/models/product-master/ProductCategory";
import { HsnCode } from "@/middleware/models/product-master/HsnCode";
import { ProductTag } from "@/middleware/models/product-master/ProductTag";
import { ProcurementType } from "@/middleware/models/product-master/ProcurementType";

import { nullable, z } from "zod";
import { toast } from "sonner";
import { Skeleton } from "@/components/ui/skeleton";
import { ProductCardGrid } from "@/components/product-card-grid";
import { ProductTable } from "@/components/product-table";
import { VinculumHierarchyDialog } from "@/components/vinculum-hierarchy-dialog";
import InfiniteScroll from "react-infinite-scroll-component";

import { useProductDropdownStore } from "@/stores/dropdownStore";
import useStore from "@/stores/authStore";
import useSearchStore from "@/stores/searchStore";
import {
  ProductBombingSku,
  ProductBomingService,
} from "@/middleware/services/product-master/ProductBomingService";

import ImageBombingCarouselDialog from "@/components/ui/ImageBombingCarouselDialog";
import BulkPrintLabelDialog from "@/components/BulkPrintLabelDialog";

import imageCompression from "browser-image-compression";

type MessageState = {
  type: "success" | "error";
  text: string;
};

// Schema
const ProductSchema = z.object({
  sku: z.string().min(1, "SKU is required"),
  // name: z.string().min(1, "Name is required"),
  mrp: z.number().nullable().optional(),
  cop: z.number().min(0, "COP is required"),
  asp: z.number().nullable().optional(),

  // Optional fields
  fnsku: z.string().optional().nullable(),
  fnsku: z.string().optional().nullable(),
  is_bundle: z.boolean().optional(),
  requires_barcode_sku: z.boolean().optional(),
  requires_dimensions: z.boolean().optional(),
  category: z.number().nullable().optional(),
  sub_category: z.number().nullable().optional(),
  rm_category_id: z.number().nullable().optional(),
  rm_type: z.string().nullable().optional(),
  rm_shape: z.string().nullable().optional(),
  rm_bin: z.string().nullable().optional(),
  barcode: z.string().nullable().optional(),
  asin: z.string().nullable().optional(),
  myntra_style_id: z.string().nullable().optional(),
  blinkit_item_code: z.string().nullable().optional(),
  nykaa_style_id: z.string().nullable().optional(),
  nykaa_fashion_style_id: z.string().nullable().optional(),
  color: z.string().optional(),
  size: z.number().nullable().optional(),
  hsn: z.number().nullable().optional(),
  tagIds: z.array(z.number()).optional(),
  unit_of_measure: z.string().optional(),
  classification: z.number().nullable().optional(),
  material: z.string().optional(),
  weight: z.number().optional(),
  height_dimension: z.number().optional(),
  width_dimension: z.number().optional(),
  length_dimension: z.number().optional(),

  image_url: z.string().optional(),
  calculated_mrp: z.number().optional(),
  landing_price: z.number().optional(),
  cogs: z.number().optional(),
  description: z.string().optional(),
  remark: z.string().optional(),
  vendor_lead_time: z.number().nullable().optional(),
  moq: z.number().nullable().optional(),
  status: z.string().nullable().optional(),
  type: z.string().nullable().optional(),
  type: z.string().nullable().optional(),
  value: z.string().nullable().optional(),
  utilization: z.string().nullable().optional(),
  min_stock: z.number().nullable().optional(),
  max_stock: z.number().nullable().optional(),
  available_stock: z.number().nullable().optional(),
  daily_run_rate: z.number().nullable().optional(),
  preferred_vendor_ids: z.array(z.number()).optional(),
  procurement_type_ids: z.array(z.number()).optional(),

  min_batch_qty: z
    .number()
    .min(1, "Batch size must be at least 1")
    .nullable()
    .optional(),
});
const ProductCreateSchema = ProductSchema.superRefine((data, ctx) => {
  // 1. Check if it's a Bundle AND we are performing a Create operation
  if (data.is_bundle === true) {
    // We must ensure the BOM list exists and has items.
    // NOTE: bombingFormState is defined outside this schema, so we rely on
    // passing that state into the validation block where handleSaveProduct is executed.
    // We cannot easily access bombingFormState directly inside Zod's .superRefine here.
    // For simplicity and direct control, we will handle the BOM check directly
    // inside the handleSaveProduct function, not in Zod.
  }
});
type ProductForm = z.infer<typeof ProductSchema>; // Define ProductForm type

function ProductsPage() {
  const router = useRouter();
  const role = useStore((state) => state.user?.role);
  const userId = useStore((state) => state.user?.id);
  const validationToken = useStore((state) => state.validationToken);
  const searchTerm = useSearchStore((state) => state.searchTerm);
  const [UploadDialogOpen, setUploadDialogOpen] = useState(false);
  const [products, setProducts] = useState<Product[]>([]);
  const [noProducts, setNoProducts] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [viewMode, setViewMode] = useState<"card" | "table">("table");
  // const [dropdownsLoading, setDropdownsLoading] = useState(true);
  const setDropdowns = useProductDropdownStore((state) => state.setDropdowns);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Pagination, filtering, and caching state
  const queryCache = useRef<Record<string, any>>({});
  const [page, setPage] = useState<number>(1);
  const [hasMore, setHasMore] = useState<boolean>(true);
  const [hasPrev, setHasPrev] = useState<boolean>(false);
  const [totalItems, setTotalItems] = useState<number>(0);
  const [totalPages, setTotalPages] = useState<number>(0);
  const [activeTab, setActiveTab] = useState<
    "pending_data" | "ready_to_approve" | "all"
  >("pending_data");

  // New Filters
  const [yearFilter, setYearFilter] = useState<number | null>(null);
  const [monthFilter, setMonthFilter] = useState<number | null>(null);
  const [pendingActionFilter, setPendingActionFilter] = useState<string | null>(
    null,
  );
  const [typeFilter, setTypeFilter] = useState<string | null>("Finished Goods");
  const [activePendingActions, setActivePendingActions] = useState<string[]>([]);
  const [isInitialized, setIsInitialized] = useState(false);

  // Initialize from sessionStorage on mount
  useEffect(() => {
    if (typeof window !== "undefined") {
      const savedPage = sessionStorage.getItem("productListPage");
      const savedTab = sessionStorage.getItem("productListTab") as any;
      const savedYear = sessionStorage.getItem("productListYear");
      const savedMonth = sessionStorage.getItem("productListMonth");
      const savedAction = sessionStorage.getItem("productListAction");
      const savedType = sessionStorage.getItem("productListType");

      if (savedPage) setPage(parseInt(savedPage));
      if (savedTab) setActiveTab(savedTab);
      if (savedYear) setYearFilter(parseInt(savedYear));
      if (savedMonth) setMonthFilter(parseInt(savedMonth));
      if (savedAction) setPendingActionFilter(savedAction);

      // Default type to 'Finished Goods' if nothing is saved in session
      if (savedType !== null) {
        setTypeFilter(savedType === "all" ? null : savedType);
      } else {
        setTypeFilter("Finished Goods");
      }

      setIsInitialized(true);

      // Fetch dynamic active pending actions
      ProductsService.getProductPendingActionSummary()
        .then((res) => setActivePendingActions(res.active_actions || []))
        .catch((err) =>
          console.error("Failed to load pending action summary:", err),
        );
    }
  }, []);

  // Sync to sessionStorage when state changes
  useEffect(() => {
    if (isInitialized && typeof window !== "undefined") {
      sessionStorage.setItem("productListPage", page.toString());
      sessionStorage.setItem("productListTab", activeTab);

      if (yearFilter)
        sessionStorage.setItem("productListYear", yearFilter.toString());
      else sessionStorage.removeItem("productListYear");

      if (monthFilter)
        sessionStorage.setItem("productListMonth", monthFilter.toString());
      else sessionStorage.removeItem("productListMonth");

      if (pendingActionFilter)
        sessionStorage.setItem("productListAction", pendingActionFilter);
      else sessionStorage.removeItem("productListAction");

      if (typeFilter) sessionStorage.setItem("productListType", typeFilter);
      else sessionStorage.setItem("productListType", "all");
    }
  }, [
    page,
    activeTab,
    yearFilter,
    monthFilter,
    pendingActionFilter,
    typeFilter,
    isInitialized,
  ]);

  const [pendingCount, setPendingCount] = useState<number>(0);
  const [readyCount, setReadyCount] = useState<number>(0);
  const [barcodePendingCount, setBarcodePendingCount] = useState<number>(0);
  const [vinculumPendingCount, setVinculumPendingCount] = useState<number>(0);
  const [isDownloadingBarcode, setIsDownloadingBarcode] = useState(false);
  const [showVinculumDialog, setShowVinculumDialog] = useState(false);
  const PER_PAGE = 12; // Number of items per page
  const [rawMaterialCategories, setRawMaterialCategories] = useState<
    ProductCategory[]
  >([]);

  // Show Print label Button
  const [showPrintLabelButton, setShowPrintLabelButton] = useState<number[]>([]);
  const handlePrintLabelCheckboxChange = (id: number, checked: boolean) => {
    if (checked) {
      setShowPrintLabelButton((prev) => [...prev, id]);
    } else {
      setShowPrintLabelButton((prev) =>
        prev.filter((selectedId) => selectedId != id),
      );
    }
  };

  // Show Print label Dialog Box
  const [showPrintLabelDialog, setShowPrintLabelDialog] = useState(false);

  // For create product form - Using the dropdowns from the store
  const [categories, setCategories] = useState<ProductCategory[]>([]);
  const [subCategories, setSubCategories] = useState<ProductSubCategory[]>([]);
  const [sizes, setSizes] = useState<ProductSize[]>([]);
  const [hsnCodes, setHsnCodes] = useState<HsnCode[]>([]);
  const [classification, setClassification] = useState<ProductClassification[]>([]);
  const [tags, setTags] = useState<ProductTag[]>([]);
  const [allVendors, setAllVendors] = useState<User[]>([]);
  const [procurementTypes, setProcurementTypes] = useState<ProcurementType[]>([]);

  const [bombingSkus, setBombingSkus] = useState<ProductBombingSku[]>([]);
  const [bombingMessage, setBombingMessage] = useState<MessageState | null>(null);
  const [isLoadingSkus, setIsLoadingSkus] = useState(false);
  const [bombingFormState, setBombingFormState] = useState<{
    selectedSkus: string[];
    quantity: string;
    unitOfMeasure: string;
    imageUrl: string;
    bombingData: any[];
  }>({
    selectedSkus: [],
    quantity: "",
    unitOfMeasure: "",
    imageUrl: "",
    bombingData: [],
  });

  const [showBulkPrintLabelDialog, setShowBulkPrintLabelDialog] = useState(false);

  // Define form fields in a dictionary-like structure
  const formFieldConfigs = [
    { name: "sku", label: "SKU", type: "text", initialValue: "" },
    { name: "fnsku", label: "FNSKU(amazon)", type: "text", initialValue: null },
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
    // Dropdown fields that will be handled separately for selection
    { name: "category", label: "Category", type: "number", initialValue: null },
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
    {
      name: "moq",
      label: "MOQ",
      type: "number",
      initialValue: null,
    },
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
    {
      name: "type",
      label: "Type",
      type: "text",
      initialValue: null,
    },
    {
      name: "status",
      label: "Status",
      type: "text",
      initialValue: null,
    },
    {
      name: "status",
      label: "Status",
      type: "text",
      initialValue: null,
    },
    {
      name: "value",
      label: "Value",
      type: "text",
      initialValue: "LOW", // Set initial value here
    },
    {
      name: "utilization",
      label: "Utilization",
      type: "text",
      initialValue: "LOW", // And here
    },
    { name: "min_batch_qty", label: "Min Batch Size (MFG)", type: "number" },
  ];

  // Initialize formState based on the formFieldConfigs
  const initialFormState: ProductForm = formFieldConfigs.reduce((acc, field) => {
    // @ts-ignore
    acc[field.name] = field.initialValue;
    return acc;
  }, {}) as ProductForm;

  const [formState, setFormState] = useState<any>({
    ...initialFormState,
    value: "LOW",
    utilization: "LOW",
    preferred_vendor_ids: [],
  });

  const selectedImages = useRef<File[]>([]); // Use useRef for selectedImages
  const [imagePreviews, setImagePreviews] = useState<string[]>([]);
  const productIdRef = useRef<number | null | undefined>(null);

  // as we have shopify urls and not local endpoints
  const getFullImageUrl = (path: string) => `${path}`;

  // This function will load all dropdown data
  const loadAllDropdownData = useCallback(async () => {
    // setDropdownsLoading(true);
    try {
      const [
        cats,
        rmCats,
        szs,
        hsn,
        cls,
        productTagsResponse,
        vendors,
        procurementTypes,
      ] = await Promise.all([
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
      setProcurementTypes(procurementTypes || []);
      if (productTagsResponse && Array.isArray(productTagsResponse.tags)) {
        setTags(productTagsResponse.tags);
      } else {
        setTags([]);
      }
      setDropdowns({
        globalhsnCodes: hsn,
        globalclassifications: cls,
      });
    } catch (error) {
      console.error("Failed to load dropdown data:", error);
      toast.error("Failed to load product form data.");
    }
    // finally {
    //   setDropdownsLoading(false); // Set loading to false when done
    // }
  }, [setDropdowns]);

  const loadNotApprovedCount = useCallback(async () => {
    try {
      const pendingRes = await ProductsService.getProducts(
        1,
        1,
        "",
        null,
        null,
        undefined,
        undefined,
        false,
        "pending",
      );
      setPendingCount(pendingRes?.pagination?.total_items ?? 0);

      const readyRes = await ProductsService.getProducts(
        1,
        1,
        "",
        null,
        null,
        undefined,
        undefined,
        false,
        "ready",
      );
      setReadyCount(readyRes?.pagination?.total_items ?? 0);

      try {
        const barcodeCountRes = await ProductsService.getBarcodePendingCount();
        setBarcodePendingCount(barcodeCountRes?.count ?? 0);
      } catch (err) {
        console.error("Failed to load barcode pending count", err);
      }

      try {
        const vinculumCountRes = await ProductsService.getVinculumPendingCount();
        setVinculumPendingCount(vinculumCountRes?.count ?? 0);
      } catch (err) {
        console.error("Failed to load vinculum pending count", err);
      }
    } catch (e) {
      console.error("Failed to load counts", e);
    }
  }, []);

  const loadProducts = useCallback(
    async (
      pageNum = 1,
      term = searchTerm,
      tab = activeTab,
      y = yearFilter,
      m = monthFilter,
      pAction = pendingActionFilter,
      tFilter = typeFilter,
    ) => {
      // Don't load until state is initialized from sessionStorage to prevent flash of wrong data
      if (!isInitialized && typeof window !== "undefined") return;

      setIsLoading(true);
      const valid = await validationToken();
      if (!valid) {
        router.push("/auth/login");
        return;
      }
      try {
        const isApprovedVal = tab === "all" ? null : false;
        const approvalStageVal =
          tab === "pending_data"
            ? "pending"
            : tab === "ready_to_approve"
              ? "ready"
              : null;

        // Only apply filters if they are visible in the current tab
        const appliedYear = tab === "all" ? y : null;
        const appliedMonth = tab === "all" ? m : null;
        const appliedAction = tab === "pending_data" ? pAction : null;
        const appliedType = tab === "all" ? tFilter : null; // As requested, apply to All Products tab. Or maybe all tabs? The user said "in the all products tab another filter which is type". Let's apply it everywhere if it makes sense, but strictly per instruction: it's for the all products tab. Wait, if it's default 'Finished Goods', does it apply everywhere? We'll apply it everywhere so the counts match.
        // Wait, applying everywhere is better:
        const currentTypeFilter = tab === "all" ? tFilter : null;

        // Include new filters in cache key
        const cacheKey = `${pageNum}-${term.trim()}-${isApprovedVal}-${approvalStageVal}-${appliedYear}-${appliedMonth}-${appliedAction}-${currentTypeFilter}`;
        if (queryCache.current[cacheKey]) {
          const res = queryCache.current[cacheKey];

          // Auto-reset if cache returns 0 products on a filtered action
          if (res.products.length === 0 && appliedAction) {
            setPendingActionFilter(null);
            sessionStorage.removeItem("productListAction");
            ProductsService.getProductPendingActionSummary().then((r) =>
              setActivePendingActions(r.active_actions || []),
            );
            return;
          }

          console.log("Loaded products from cache:", res.products);
          setProducts(res.products);
          setNoProducts(res.products.length === 0);
          if (res.pagination) {
            setTotalItems(res.pagination.total_items);
            setTotalPages(res.pagination.total_pages);
            setHasMore(res.pagination.has_next);
            setHasPrev(res.pagination.has_prev);
          }
          setPage(pageNum);
          setIsLoading(false);
          return;
        }

        const res = await ProductsService.getProducts(
          pageNum,
          PER_PAGE,
          term.trim(),
          null,
          currentTypeFilter,
          undefined,
          undefined,
          isApprovedVal,
          approvalStageVal,
          appliedYear,
          appliedMonth,
          appliedAction,
        );

        if (res && res.products) {
          queryCache.current[cacheKey] = res;

          // Auto-reset if API returns 0 products on a filtered action
          if (res.products.length === 0 && appliedAction) {
            setPendingActionFilter(null);
            sessionStorage.removeItem("productListAction");
            ProductsService.getProductPendingActionSummary().then((r) =>
              setActivePendingActions(r.active_actions || []),
            );
            return;
          }

          console.log("Fetched products:", res.products);
          setProducts(res.products);
          setNoProducts(res.products.length === 0);
          if (res.pagination) {
            setTotalItems(res.pagination.total_items);
            setTotalPages(res.pagination.total_pages);
            setHasMore(res.pagination.has_next);
            setHasPrev(res.pagination.has_prev);
          }
          setPage(pageNum);
        } else {
          setProducts([]);
          setNoProducts(true);
          setHasMore(false);
          setHasPrev(false);
        }
      } catch (error: any) {
        setProducts([]);
        setNoProducts(true);
        setHasMore(false);
        setHasPrev(false);
        if (error?.status !== 204) {
          console.error("Fetch products failed:", error);
          toast.error("Failed to load products");
        }
      } finally {
        setIsLoading(false);
      }
    },
    [
      validationToken,
      router,
      searchTerm,
      activeTab,
      yearFilter,
      monthFilter,
      pendingActionFilter,
      isInitialized,
    ],
  );

  useEffect(() => {
    const loadSkus = async () => {
      setIsLoadingSkus(true);
      try {
        // Call the new service to fetch the data
        const fetchedSkus = await ProductBomingService.getBomingskus();
        setBombingSkus(fetchedSkus);
        setBombingMessage({
          type: "success",
          text: "SKU list loaded successfully.",
        });
      } catch (error) {
        console.error("Failed to fetch SKUs:", error);
        setBombingMessage({ type: "error", text: "Failed to load SKU list." });
      } finally {
        setIsLoadingSkus(false);
      }
    };

    loadSkus();
  }, []);

  const handleBombingFormChange = (key: string, value: any) => {
    setBombingFormState((prev) => ({ ...prev, [key]: value }));
  };

  const handleFileUpload = async (
    file: File,
    uploadType: "create" | "stock",
    updateDate?: Date,
  ) => {
    try {
      if (uploadType === "stock") {
        // Call the new stock update service
        const res = await ProductsService.postProductBulkUpdateStock(
          file,
          updateDate,
        );
        toast.success(res.message || "Stock levels updated successfully.");
      } else {
        // This is the original 'create' new products logic
        const res = await ProductsService.postProductBulkImport(file);
        toast.success(res.message || "Products were imported successfully.");
      }
      // Clear cache on update
      queryCache.current = {};
      // Reload the product list to show changes
      loadProducts(1, searchTerm, activeTab);
      loadNotApprovedCount();
    } catch (error: any) {
      // Display a more helpful error message from the backend if available
      const errorMessage =
        error.body?.message || "An error occurred during the upload.";
      toast.error(errorMessage);
      console.error("Upload error:", error);
    }
  };

  const handleSaveProduct = async () => {
    const result = ProductSchema.safeParse(formState);
    if (!result.success) {
      toast.error(result.error.errors[0].message);
      return;
    }
    if (!selectedImages.current || selectedImages.current.length === 0) {
      toast.error("At least one product image is required.");
      return;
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
      toast.error("BOM components are required for In-House or Job Work products.");
      return;
    }

    if (hasComponents) {
      const invalidComponent = bombingFormState.bombingData.find(
        (item: any) => !item.quantity || Number(item.quantity) <= 0,
      );
      if (invalidComponent) {
        toast.error(
          `BOM component quantity for SKU ${invalidComponent.sku} must be greater than 0.`,
        );
        return;
      }
    }

    if (isBundle && !hasComponents) {
      toast.error(
        "Product is marked as a Bundle but has no components (BOM). Please add components.",
      );
      return; // Stop the save process
    }

    setIsSubmitting(true);
    try {
      // 1. Create the product first to get a product ID
      const newProduct = await ProductsService.postProductCreate(formState);
      productIdRef.current = newProduct.id;

      let successMessage = "Product created successfully";

      // 2. Iterate and save the 'boming data' for each selected SKU.
      if (productIdRef.current && bombingFormState.bombingData?.length > 0) {
        // Use Promise.all to save all bombing data entries concurrently
        // This maps each item in bombingData to an async API call
        await Promise.all(
          bombingFormState.bombingData?.map((bomItem: any) =>
            ProductBomingService.postProductionBoming({
              product_id: productIdRef.current as number, // Pass the correct product ID
              skus: bomItem.sku, // Pass the SKU directly as a string
              unit_of_measure: bomItem.unit_of_measure,
              quantity: Number(bomItem.quantity),

              image_url: bomItem.image_url, // Pass the image URL if available
            }),
          ),
        );
        successMessage = "Product and BOM data created successfully";
        console.log("BOM data saved successfully", bombingFormState.bombingData);
      }

      // 3. Handle image uploads if they exist.
      if (productIdRef.current && selectedImages.current.length > 0) {
        const imageUploadResponse =
          await ProductsImageService.postProductImageImages(
            productIdRef.current,
            selectedImages.current,
          );

        const uploadedImageUrls = imageUploadResponse.image_urls.join(",");

        console.log("Image upload response:", imageUploadResponse);

        await ProductsService.patchProductEdit({
          id: productIdRef.current,
          image_url: uploadedImageUrls,
        });

        // Update the message to reflect all saved data
        successMessage = "Product, BOM data, and images created successfully";
      }

      setIsSubmitting(false);
      toast.success(successMessage);

      setDialogOpen(false);
      setFormState(initialFormState);
      selectedImages.current = [];
      setImagePreviews([]);

      // Clear cache on create
      queryCache.current = {};
      loadProducts(1, searchTerm, activeTab);
      loadNotApprovedCount();
    } catch (error: any) {
      console.error("Error saving product or images:", error);
      let errorMessage = "Failed to save product. Please try again.";
      // Check for the pattern you use in your file upload
      if (error && error.body && typeof error.body.message === "string") {
        errorMessage = error.body.message;
      } else if (
        error &&
        typeof error.message === "string" &&
        error.message.length > 0
      ) {
        // This will catch "Barcode or SKU already exists."
        errorMessage = error.message;
      }

      toast.error(errorMessage);
      setIsSubmitting(false);
    }
  };

  const filteredProducts = products;

  // Central data loading for products based on state
  useEffect(() => {
    if (isInitialized) {
      loadProducts(
        page,
        searchTerm.trim(),
        activeTab,
        yearFilter,
        monthFilter,
        pendingActionFilter,
        typeFilter,
      );
    }
  }, [
    page,
    searchTerm,
    activeTab,
    yearFilter,
    monthFilter,
    pendingActionFilter,
    typeFilter,
    loadProducts,
    isInitialized,
  ]);

  useEffect(() => {
    loadNotApprovedCount();
  }, [loadNotApprovedCount]);

  useEffect(() => {
    loadAllDropdownData();
  }, []);

  // Fetch subcategories when category changes in the form
  useEffect(() => {
    if (formState.category) {
      ProductSubCategoriesService.postProductSubCategories(
        Number(formState.category),
      ).then((response) => {
        const subs = response || [];
        setSubCategories(subs);
        setFormState((prev: any) => ({
          ...prev,
          sub_category: subs.length ? undefined : null,
        }));
      });
    } else {
      setSubCategories([]);
      setFormState((prev: any) => ({
        ...prev,
        sub_category: null,
      }));
    }
  }, [formState.category]);

  const handleViewProduct = (productId: number | undefined) => {
    if (productId === undefined) {
      router.push(notFound());
    }
    router.push(`/product-master/products/${productId}`);
  };

  const handleFormChange = (field: keyof ProductForm, value: any) => {
    if (
      ["is_bundle", "requires_barcode_sku", "requires_dimensions"].includes(
        field as string,
      )
    ) {
      setFormState((prev: any) => ({
        ...prev,
        [field]: Boolean(value),
      }));
      return; // CRITICAL: Stop the function here.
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

      setFormState((prev: any) => ({
        ...prev,
        procurement_type_ids: selectedIds,
        classification: classifId,
      }));
      return;
    }
    // Use keyof ProductForm for field
    const fieldConfig = formFieldConfigs.find((config) => config.name === field);
    if (!fieldConfig) return;

    let processedValue = value;

    if (fieldConfig.type === "number") {
      processedValue = value === "" ? null : Number(value);
    } else if (fieldConfig.type === "array" && !Array.isArray(value)) {
      // For multi-selects like tags/fabrics where the value might be an array
      // This might need more specific handling based on your Combobox/MultiSelect implementation
      processedValue = Array.isArray(value) ? value : [value];
    } else if (value === "") {
      if (fieldConfig.type === "number") {
        processedValue = 0;
      } else if (fieldConfig.type === "array") {
        processedValue = [];
      } else {
        processedValue = "";
      }
    }

    setFormState((prev: any) => ({
      ...prev,
      [field]: processedValue,
    }));
  };

  const handleImageChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files) return;

    // Limit to 5 files
    const newImages: File[] = Array.from(files).slice(0, 5);

    // Compression options
    const options = {
      maxSizeMB: 0.95, // target max size per file

      maxWidthOrHeight: 1600, // resize if very large
      useWebWorker: true,
      fileType: "image/jpeg", // force JPEG output
    };

    // Process each file
    const compressedFiles = await Promise.all(
      newImages?.map(async (file) => {
        try {
          const compressed = await imageCompression(file, options);
          return new File([compressed], file.name.replace(/\.\w+$/, ".jpg"), {
            type: "image/jpeg",
          });
        } catch (err) {
          console.error("Compression failed for", file.name, err);
          return file; // fallback to original file
        }
      }),
    );

    // Save compressed files into your ref
    selectedImages.current = compressedFiles;

    // Generate previews
    const previews = compressedFiles?.map((file) => URL.createObjectURL(file));
    setImagePreviews(previews);
  };

  const handleDownloadBarcode = async () => {
    setIsDownloadingBarcode(true);
    try {
      const blob = await ProductsService.downloadBarcodeExport();

      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `barcode_pending_${new Date()
        .toISOString()
        .slice(0, 10)}.xlsx`;

      document.body.appendChild(link);
      link.click();

      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);

      toast.success("Barcode export downloaded successfully!");

      // Clear cache just in case
      queryCache.current = {};
      // Reload products to reflect changes (as is_barcode_downloaded will be true)
      loadProducts(1, searchTerm, activeTab);
      loadNotApprovedCount();
    } catch (err: any) {
      console.error("Failed to download barcode export", err);
      toast.error(err.message || "Failed to download barcode export");
    } finally {
      setIsDownloadingBarcode(false);
    }
  };

  // Loading indicator component
  const LoadingIndicator = () => (
    <div className="flex justify-center p-4">
      <div className="w-8 h-8 rounded-full border-4 border-gray-200 border-t-black-500 animate-spin"></div>
    </div>
  );
  return (
    <div className="min-h-screen flex flex-col">
      <main className="flex-1 container py-4 md:py-8">
        <div className="flex flex-col md:flex-row md:justify-between md:items-center mb-4 md:mb-6 sticky top-16 z-40 py-2 bg-background gap-3">
          <div className="flex items-center space-x-4">
            <h1 className="text-xl md:text-2xl font-bold">Products</h1>
            <div className="flex items-center space-x-2">
              <LayoutGrid
                size={18}
                className={
                  viewMode === "card" ? "text-primary" : "text-muted-foreground"
                }
              />
              <Switch
                checked={viewMode === "table"}
                onCheckedChange={(checked) =>
                  setViewMode(checked ? "table" : "card")
                }
              />
              <List
                size={18}
                className={
                  viewMode === "table" ? "text-primary" : "text-muted-foreground"
                }
              />
            </div>
          </div>
          <div className="flex items-center gap-2">
            {activeTab === "all" && showPrintLabelButton.length > 0 && (
              <Button
                onClick={() => {
                  setShowPrintLabelDialog(true);
                }}
              >
                Print Label
              </Button>
            )}
            {role !== undefined && (role === 1 || role === 7) && (
              <Button
                onClick={async () => {
                  try {
                    // Call the API service method
                    const response = await ProductsService.getProductBulkExport();
                    ProductsService.convertBlob(response);
                  } catch (error) {
                    console.error("Excel Fetching Error");
                  }
                }}
              >
                Bulk Export
              </Button>
            )}
            {activeTab === "pending_data" &&
              barcodePendingCount > 0 &&
              (role === 7 || userId === 6 || userId === 23) && (
                <Button
                  onClick={handleDownloadBarcode}
                  disabled={isDownloadingBarcode}
                  variant="outline"
                  className="border-amber-500 text-amber-600 hover:bg-amber-50 hover:text-amber-700 dark:border-amber-700 dark:text-amber-500"
                >
                  {isDownloadingBarcode ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />{" "}
                      Downloading...
                    </>
                  ) : (
                    "Download for Barcode Generation"
                  )}
                </Button>
              )}
            {activeTab === "pending_data" &&
              vinculumPendingCount > 0 &&
              (role === 7 || userId === 23 || userId === 225) && (
                <Button
                  onClick={() => setShowVinculumDialog(true)}
                  variant="outline"
                  className="border-indigo-500 text-indigo-600 hover:bg-indigo-50 hover:text-indigo-700 dark:border-indigo-700 dark:text-indigo-500"
                >
                  Download for Vinculum Generation
                </Button>
              )}
            {role !== undefined && (role === 1 || role === 7) && (
              <Button onClick={() => setUploadDialogOpen(true)}>Bulk Upload</Button>
            )}
            <UploadFileDialog
              onUpload={handleFileUpload}
              open={UploadDialogOpen}
              setOpen={setUploadDialogOpen}
              showUploadOptions={true}
            />
            <VinculumHierarchyDialog
              open={showVinculumDialog}
              setOpen={setShowVinculumDialog}
              onDownloadSuccess={() => {
                loadProducts(1, searchTerm, activeTab);
                loadNotApprovedCount();
              }}
            />
            {role !== undefined && (role === 1 || role === 7 || role === 4) && (
              <Button onClick={() => setShowBulkPrintLabelDialog(true)}>
                Bulk Print Label
              </Button>
            )}
            {/* Dialog for Bulk Print Labels */}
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
            {/* Dialog of Print Labels */}
            <Dialog
              open={showPrintLabelDialog}
              onOpenChange={setShowPrintLabelDialog}
            >
              <DialogContent
                aria-describedby="print-label-dialog"
                className="max-w-full sm:max-w-[95vw] md:max-w-7xl p-0 h-[90vh] md:h-auto"
              >
                <PrintLabelDialog
                  selectedIds={showPrintLabelButton}
                  setSelectedIds={setShowPrintLabelButton}
                  onclose={() => setShowPrintLabelDialog(false)}
                />
              </DialogContent>
            </Dialog>
          </div>
        </div>

        <Tabs
          value={activeTab}
          onValueChange={(val) => {
            setActiveTab(val as "pending_data" | "ready_to_approve" | "all");
            setShowPrintLabelButton([]);
            setPage(1);
          }}
          className="w-full mb-6"
        >
          <TabsList className="grid w-full lg:max-w-[700px] grid-cols-1 md:grid-cols-3">
            <TabsTrigger value="pending_data">
              Pending Data ({pendingCount})
            </TabsTrigger>
            <TabsTrigger value="ready_to_approve">
              Ready to Approve ({readyCount})
            </TabsTrigger>
            <TabsTrigger value="all">All Products</TabsTrigger>
          </TabsList>
        </Tabs>

        {/* Filters */}
        <div className="flex flex-wrap gap-4 mb-6">
          {activeTab === "pending_data" && (
            <div className="w-full md:w-64">
              <Select
                value={pendingActionFilter || "all"}
                onValueChange={(val) => {
                  const newAction = val === "all" ? null : val;
                  setPendingActionFilter(newAction);
                  setPage(1);
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Filter by Pending Action" />
                </SelectTrigger>
                <SelectContent className="max-h-64 overflow-y-auto">
                  <SelectItem value="all">All Pending</SelectItem>
                  {activePendingActions.includes("name_desc") && (
                    <SelectItem value="name_desc">Name / Description</SelectItem>
                  )}
                  {activePendingActions.includes("pricing") && (
                    <SelectItem value="pricing">
                      Pricing (MRP/ASP/COP/COGS)
                    </SelectItem>
                  )}
                  {activePendingActions.includes("tags") && (
                    <SelectItem value="tags">Collections (Tags)</SelectItem>
                  )}
                  {activePendingActions.includes("dimensions") && (
                    <SelectItem value="dimensions">
                      Dimensions (Weight/H/W/L)
                    </SelectItem>
                  )}
                  {activePendingActions.includes("procurement_type") && (
                    <SelectItem value="procurement_type">
                      Procurement Type
                    </SelectItem>
                  )}
                  {activePendingActions.includes("vendor") && (
                    <SelectItem value="vendor">
                      Vendor Details (Lead Time/MOQ)
                    </SelectItem>
                  )}
                  {activePendingActions.includes("bom") && (
                    <SelectItem value="bom">Bill of Materials (BOM)</SelectItem>
                  )}
                  {activePendingActions.includes("min_batch") && (
                    <SelectItem value="min_batch">Min Batch Quantity</SelectItem>
                  )}
                  {activePendingActions.includes("hsn") && (
                    <SelectItem value="hsn">HSN Code</SelectItem>
                  )}
                  {activePendingActions.includes("barcode") && (
                    <SelectItem value="barcode">Barcode</SelectItem>
                  )}
                  {activePendingActions.includes("competitor_price") && (
                    <SelectItem value="competitor_price">
                      Competitor Price
                    </SelectItem>
                  )}
                  {activePendingActions.includes("min_launch_qty") && (
                    <SelectItem value="min_launch_qty">Min Launch Qty</SelectItem>
                  )}
                  {activePendingActions.includes("vinculum") && (
                    <SelectItem value="vinculum">Vinculum ERP</SelectItem>
                  )}
                  {activePendingActions.includes("tally") && (
                    <SelectItem value="tally">Tally ERP</SelectItem>
                  )}
                </SelectContent>
              </Select>
            </div>
          )}

          {activeTab === "all" && (
            <div className="flex gap-4 w-full md:w-auto">
              <Select
                value={typeFilter || "all"}
                onValueChange={(val) => {
                  const newType = val === "all" ? null : val;
                  setTypeFilter(newType);
                  setPage(1);
                }}
              >
                <SelectTrigger className="w-40">
                  <SelectValue placeholder="Product Type" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Types</SelectItem>
                  <SelectItem value="Finished Goods">Finished Goods</SelectItem>
                  <SelectItem value="Raw Material">Raw Material</SelectItem>
                  <SelectItem value="Packaging">Packaging</SelectItem>
                  <SelectItem value="Semi Finished">Semi Finished</SelectItem>
                  <SelectItem value="none">No Type</SelectItem>
                </SelectContent>
              </Select>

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
          )}
        </div>

        {/* Render products based on viewMode */}
        {isLoading && products.length === 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 md:gap-6">
            {[...Array(6)]?.map((_, i) => (
              <Card
                key={i}
                className="flex flex-col overflow-hidden rounded-lg md:rounded-2xl shadow-sm"
              >
                <div className="p-3 md:p-4">
                  <Skeleton className="rounded-lg md:rounded-xl h-32 md:h-48 w-full" />
                </div>
                <CardContent className="flex-1 space-y-2 pt-0">
                  <Skeleton className="h-4 md:h-5 w-3/4" />
                  <Skeleton className="h-3 md:h-4 w-1/2" />
                  <Skeleton className="h-4 md:h-5 w-1/3" />
                </CardContent>
                <CardFooter className="justify-end pt-1 pb-3 md:pt-2 md:pb-4">
                  <Skeleton className="h-7 md:h-8 w-20" />
                </CardFooter>
              </Card>
            ))}
          </div>
        ) : noProducts ? (
          <div className="text-center py-12 md:py-20 space-y-4">
            <PackageX className="mx-auto h-8 w-8 md:h-10 md:w-10 text-gray-400" />
            <p className="text-muted-foreground text-base md:text-lg">
              No products found.
            </p>
            <Button variant="secondary" onClick={() => loadProducts(1)}>
              Reload
            </Button>
          </div>
        ) : (
          <div className="relative min-h-[400px]">
            {isLoading && (
              <div className="absolute inset-0 z-50 flex items-center justify-center bg-white/60 backdrop-blur-[2px] transition-all rounded-xl">
                <div className="flex flex-col items-center gap-3 bg-white p-6 rounded-2xl shadow-xl border border-primary/10">
                  <Loader2 className="h-10 w-10 animate-spin text-primary" />
                  <p className="text-sm font-semibold text-primary animate-pulse">
                    Fetching products...
                  </p>
                </div>
              </div>
            )}

            {viewMode === "card" ? (
              <ProductCardGrid
                products={products}
                isLoading={isLoading}
                onViewProduct={handleViewProduct}
                getImageUrl={getFullImageUrl}
              />
            ) : (
              <ProductTable
                products={products}
                categories={categories}
                sub_category={subCategories}
                sizes={sizes}
                hsn_code={hsnCodes}
                selectedProductIds={showPrintLabelButton}
                onViewProduct={handleViewProduct}
                onToggleProductSelection={handlePrintLabelCheckboxChange}
                hasMore={false}
                onLoadMore={() => {}}
                isLoading={isLoading}
                showSelection={activeTab === "all"}
              />
            )}
          </div>
        )}

        {/* ── Pagination ── */}
        {!isLoading && totalPages > 1 && (
          <div className="mt-8 flex items-center justify-between border-t pt-6 pb-10">
            <p className="text-sm text-muted-foreground">
              Showing{" "}
              <span className="font-medium">{(page - 1) * PER_PAGE + 1}</span> to{" "}
              <span className="font-medium">
                {Math.min(page * PER_PAGE, totalItems)}
              </span>{" "}
              of <span className="font-medium">{totalItems}</span> results
            </p>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setPage(page - 1)}
                disabled={!hasPrev || isLoading}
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
                      variant={pageNum === page ? "default" : "outline"}
                      size="sm"
                      onClick={() => setPage(pageNum)}
                      className={
                        pageNum === page
                          ? "bg-amber-500 hover:bg-amber-600 text-white border-amber-500 h-9 w-9 p-0"
                          : "h-9 w-9 p-0"
                      }
                      disabled={isLoading}
                    >
                      {pageNum}
                    </Button>
                  );
                })}
              </div>

              <Button
                variant="outline"
                size="sm"
                onClick={() => setPage(page + 1)}
                disabled={!hasMore || isLoading}
                className="h-9 px-4"
              >
                Next <ChevronRight className="ml-2 h-4 w-4" />
              </Button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

export default withAuth(ProductsPage, [1, 2, 3, 4, 5, 7, 8, 10]);
