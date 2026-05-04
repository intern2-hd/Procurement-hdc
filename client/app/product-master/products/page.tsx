"use client";

import { useEffect, useState, useRef, useCallback } from "react";
import { notFound, useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter } from "@/components/ui/card";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { PackageX, LayoutGrid, List } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { withAuth } from "@/components/auth/withAuth";
import { PrintLabelDialog } from "@/components/print-label-dialog";
import {
  ProductsService,
  ProductCategoriesService,
  ProductSubCategoriesService,
  ProductBrandsService,
  ProductSizesService,
  HsnCodesService,
  ProductsImageService,
  ProductClassificationsService,
  ProductFabricsService,
  ProductTagsService,
  UsersService,
  ProcurementTypesService,
} from "@/middleware";
import { User } from "@/middleware/models/User";

import { UploadFileDialog } from "@/components/ui/bulk-upload";
import { Product } from "@/middleware/models/product-master/Product";
import { ProductSubCategory } from "@/middleware/models/product-master/ProductSubCategory";
import { ProductBrand } from "@/middleware/models/product-master/ProductBrand";
import { ProductSize } from "@/middleware/models/product-master/ProductSize";
import { ProductClassification } from "@/middleware/models/product-master/ProductClassification";
import { ProductCategory } from "@/middleware/models/product-master/ProductCategory";
import { ProductFabric } from "@/middleware/models/product-master/ProductFabric";
import { HsnCode } from "@/middleware/models/product-master/HsnCode";
import { ProductTag } from "@/middleware/models/product-master/ProductTag";
import { ProcurementType } from "@/middleware/models/product-master/ProcurementType";

import { nullable, z } from "zod";
import { toast } from "sonner";
import { Skeleton } from "@/components/ui/skeleton";
import { ProductCardGrid } from "@/components/product-card-grid";
import { ProductTable } from "@/components/product-table";
import { ProductFormDialog } from "@/components/product-create-dialog";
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
  brand: z.number().nullable().optional(),
  is_bundle: z.boolean().optional(),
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
  fabricIds: z.array(z.number()).optional(),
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
  priority: z.string().nullable().optional(),
  value: z.string().nullable().optional(),
  utilization: z.string().nullable().optional(),
  min_stock: z.number().nullable().optional(),
  max_stock: z.number().nullable().optional(),
  available_stock: z.number().nullable().optional(),
  daily_run_rate: z.number().nullable().optional(),
  preferred_vendor_ids: z.array(z.number()).optional(),
  procurement_type_ids: z.array(z.number()).optional(),

  min_batch_qty: z.number().min(1, "Batch size must be at least 1").nullable().optional(),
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
  const validationToken = useStore((state) => state.validationToken);
  const searchTerm = useSearchStore((state) => state.searchTerm);
  const [UploadDialogOpen, setUploadDialogOpen] = useState(false);
  const [products, setProducts] = useState<Product[]>([]);
  const [noProducts, setNoProducts] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [viewMode, setViewMode] = useState<"card" | "table">("table");
  // const [dropdownsLoading, setDropdownsLoading] = useState(true);
  const setDropdowns = useProductDropdownStore((state) => state.setDropdowns);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Pagination state
  const [page, setPage] = useState<number>(1);
  const [hasMore, setHasMore] = useState<boolean>(true);
  const [totalItems, setTotalItems] = useState<number>(0);
  const [totalPages, setTotalPages] = useState<number>(0);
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
  const [brands, setBrands] = useState<ProductBrand[]>([]);
  const [sizes, setSizes] = useState<ProductSize[]>([]);
  const [hsnCodes, setHsnCodes] = useState<HsnCode[]>([]);
  const [classification, setClassification] = useState<ProductClassification[]>([]);
  const [fabrics, setFabrics] = useState<ProductFabric[]>([]);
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
    { name: "brand", label: "Brand", type: "number", initialValue: null },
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
    { name: "fabricIds", label: "Fabrics", type: "array", initialValue: [] },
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
      name: "priority",
      label: "Class (Priority)",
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
        brs,
        szs,
        hsn,
        cls,
        fabs,
        productTagsResponse,
        vendors,
        procurementTypes,
      ] = await Promise.all([
        ProductCategoriesService.getProductCategories(),
        ProductCategoriesService.getRawMaterialCategories(),
        ProductBrandsService.getBrands(),
        ProductSizesService.getSizes(),
        HsnCodesService.getCodes(),
        ProductClassificationsService.getClassifications(),
        ProductFabricsService.getProductFabrics(),
        ProductTagsService.getProductTags(),
        UsersService.getAllVendors(),
        ProcurementTypesService.getProcurementTypes(),
      ]);

      setCategories(cats || []);
      setRawMaterialCategories(rmCats || []);
      setBrands(brs || []);
      setSizes(szs || []);
      setHsnCodes(hsn || []);
      setClassification(cls || []);
      setFabrics(fabs || []);
      setAllVendors(vendors || []);
      setProcurementTypes(procurementTypes || []);
      if (productTagsResponse && Array.isArray(productTagsResponse.tags)) {
        setTags(productTagsResponse.tags);
      } else {
        setTags([]); // Fallback to an empty array if the structure is wrong
      }
      setDropdowns({
        globalbrands: brs,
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

  const loadInitialData = async (term = "") => {
    setIsLoading(true);
    const valid = await validationToken();

    if (!valid) {
      router.push("/auth/login");
      return;
    }

    try {
      setProducts([]);
      setPage(1);

      const res = await ProductsService.getProducts(1, PER_PAGE, term);

      if (res && res.products && res.products.length > 0) {
        setProducts(res.products);
        setNoProducts(false);
        if (res.pagination) {
          setTotalItems(res.pagination.total_items);
          setTotalPages(res.pagination.total_pages);
          setHasMore(res.pagination.has_next);
        }
      } else {
        setNoProducts(true);
        setHasMore(false);
      }
    } catch (error: any) {
      if (error?.status === 204) {
        setNoProducts(true);
        setHasMore(false);
      } else {
        console.log(error);
        toast.error("No products found");
      }
    } finally {
      setIsLoading(false);
    }
  };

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

  const loadMoreData = async () => {
    if (!hasMore || isLoading) return;

    const nextPage = page + 1;
    setIsLoading(true);

    try {
      const res = await ProductsService.getProducts(nextPage, PER_PAGE, searchTerm);

      if (res && res.products && res.products.length > 0) {
        setProducts((prev) => [...prev, ...res.products!]);
        setPage(nextPage);
        if (res.pagination) {
          setHasMore(res.pagination.has_next);
        } else {
          setHasMore(false);
        }
      } else {
        setHasMore(false);
      }
    } catch (error) {
      console.error("Failed to fetch more products", error);
      toast.error("Failed to load more products");
      setHasMore(false);
    } finally {
      setIsLoading(false);
    }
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
      // Reload the product list to show changes
      await loadInitialData();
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
    setIsSubmitting(true);
    const isBundle = formState.is_bundle === true;
    const hasComponents = bombingFormState.bombingData?.length > 0;

    if (isBundle && !hasComponents) {
      setIsSubmitting(false);
      toast.error(
        "Product is marked as a Bundle but has no components (BOM). Please add components.",
      );
      return; // Stop the save process
    }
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
      await loadInitialData();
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

  // Initial data loading for products and all dropdowns
  useEffect(() => {
    loadInitialData(searchTerm.trim());
  }, [searchTerm]);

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
    if (field === "is_bundle") {
      setFormState((prev: any) => ({
        ...prev,
        [field]: Boolean(value),
      }));
      return; // CRITICAL: Stop the function here.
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

  // Loading indicator component
  const LoadingIndicator = () => (
    <div className="flex justify-center p-4">
      <div className="w-8 h-8 rounded-full border-4 border-gray-200 border-t-black-500 animate-spin"></div>
    </div>
  );

  // Container for table view with scroll tracking
  const TableContainer = () => (
    <div className="flex flex-col">
      <ProductTable
        products={filteredProducts}
        categories={categories}
        brands={brands}
        sub_category={subCategories}
        sizes={sizes}
        hsn_code={hsnCodes}
        selectedProductIds={showPrintLabelButton}
        onViewProduct={handleViewProduct}
        onToggleProductSelection={handlePrintLabelCheckboxChange}
        hasMore={hasMore}
        onLoadMore={loadMoreData}
        isLoading={isLoading}
      />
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
            {showPrintLabelButton.length > 0 && (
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
            {role !== undefined && (role === 1 || role === 7) && (
              <Button onClick={() => setUploadDialogOpen(true)}>Bulk Upload</Button>
            )}
            <UploadFileDialog
              onUpload={handleFileUpload}
              open={UploadDialogOpen}
              setOpen={setUploadDialogOpen}
              showUploadOptions={true}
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
            {/*Dialog to create new products*/}
            <ProductFormDialog
              open={dialogOpen}
              setOpen={setDialogOpen}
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
              brands={brands}
              sizes={sizes}
              hsnCodes={hsnCodes}
              classification={classification}
              fields={formFieldConfigs.filter((field) => {
                if (
                  ["rm_type", "rm_shape", "rm_bin"].includes(field.name) &&
                  formState.type !== "raw_material"
                ) {
                  return false;
                }
                return true;
              })} // Pass the filtered configs
              isSubmitting={isSubmitting}
              handleBombingFormChange={handleBombingFormChange}
              bombingFormState={bombingFormState}
              bomingSkus={bombingSkus}
              isLoadingSkus={isLoadingSkus}
              bombingMessage={bombingMessage}
              allVendors={allVendors}
              procurementTypes={procurementTypes}
            />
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
              No products in the database.
            </p>
            <Button variant="secondary" onClick={() => loadInitialData()}>
              Reload
            </Button>
          </div>
        ) : viewMode === "card" ? (
          <InfiniteScroll
            dataLength={filteredProducts.length}
            next={loadMoreData}
            hasMore={hasMore}
            loader={
              <p className="text-center text-muted-foreground py-4">
                Loading more products...
              </p>
            }
            endMessage={
              <p className="text-center text-muted-foreground py-4">
                {filteredProducts.length > 0
                  ? "That's all the products!"
                  : "No products match your search."}
              </p>
            }
            scrollThreshold={0.9}
          >
            <ProductCardGrid
              products={filteredProducts}
              isLoading={isLoading}
              onViewProduct={handleViewProduct}
              getImageUrl={getFullImageUrl}
            />
          </InfiniteScroll>
        ) : (
          // Table view without using InfiniteScroll component
          <TableContainer />
        )}
      </main>
    </div>
  );
}

export default withAuth(ProductsPage, [1, 2, 3, 4, 5, 7, 8, 10]);
