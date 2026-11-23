"use client";
import { useEffect, useRef, useState, useCallback } from "react";
import { useRouter, useParams } from "next/navigation";
import useStore from "@/stores/authStore";
import { Button } from "@/components/ui/button";
import { differenceInDays, formatDistanceToNow, set } from "date-fns";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { MultiSelectTag } from "@/components/ui/tags";
import { User } from "@/middleware/models/User";
import { Badge } from "@/components/ui/badge";
import { withAuth } from "@/components/auth/withAuth";
import React from "react";

import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  ProductCategoriesService,
  ProductSizesService,
  ProductSubCategoriesService,
  ProductsService,
  ProductTagsService,
  ProductCategory,
  HsnCodesService,
  ProductClassificationsService,
  ProductsImageService,
  UsersService,
  ProcurementTypesService,
  MainProductTypeService,
} from "@/middleware";
import {
  ProductBombingSku,
  ProductBomingService,
} from "@/middleware/services/product-master/ProductBomingService";

import {
  AlertCircle,
  Camera,
  ChevronLeft,
  Edit,
  FileText,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
  X,
} from "lucide-react";

import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
} from "@/components/ui/carousel";
import { DeleteConfirmationDialog } from "@/components/ui/confirm-delete";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { z, ZodError } from "zod";
import { Combobox } from "@/components/ui/combobox";
import { MultiSelect } from "@/components/ui/multi-select";
import { ProductTag } from "@/middleware/models/product-master/ProductTag";
import { ProcurementType } from "@/middleware/models/product-master/ProcurementType";
import { useProductDropdownStore } from "@/stores/dropdownStore";
import { ProductSize } from "@/middleware/models/product-master/ProductSize";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"; // Added table components

import ImageBombingCarouselDialog from "@/components/ui/ImageBombingCarouselDialog";
import { id } from "date-fns/locale";
import { FaSpinner } from "react-icons/fa";
import BOMForm from "@/components/product-creation-boming";
import BOMHistoryDialog from "@/components/BOMHistoryDialog";

import imageCompression from "browser-image-compression";
import { Loader2, History } from "lucide-react";

type MessageState = {
  type: "success" | "error";
  text: string;
};

// Zod schema for product form
const productSchema = z.object({
  sku: z.string().min(1, "SKU is required"),
  id: z.number().optional(),
  main_product_type_id: z.number().nullable().optional(),
  name: z.string().nullable().optional(),

  // Required fields
  // name: z.string().min(1, "Name is required"),
  mrp: z.number().nullable().optional(),
  cop: z.number().min(0, "COP is required"),
  asp: z.number().nullable().optional(),
  competitor_price: z.number().nullable().optional(),
  min_launch_qty: z.number().nullable().optional(),

  // Nullable optional fields based on selectedX logic
  category: z.number().nullable().optional(),
  sub_category: z.number().nullable().optional(),
  rm_category_id: z.number().nullable().optional(),
  rm_type: z.string().nullable().optional(),
  rm_shape: z.string().nullable().optional(),
  rm_bin: z.string().nullable().optional(),
  size: z.number().nullable().optional(),
  hsn: z.number().nullable().optional(),
  classification: z.number().nullable().optional(),

  barcode: z.string().nullable().optional(),
  fnsku: z.string().nullable().optional(),
  asin: z.string().nullable().optional(),
  blinkit_item_code: z.string().nullable().optional(),
  myntra_style_id: z.string().nullable().optional(),
  nykaa_style_id: z.string().nullable().optional(),
  nykaa_fashion_style_id: z.string().nullable().optional(),
  color: z.string().nullable().optional(),
  tagIds: z.array(z.number()).nullable().optional(),
  preferred_vendor_ids: z.array(z.number()).optional(),
  procurement_type_ids: z.array(z.number()).optional(),
  owner: z.string().nullable().optional(),
  unit_of_measure: z.string().nullable().optional(),
  material: z.string().nullable().optional(),
  weight: z.number().nullable().optional(),
  height_dimension: z.number().nullable().optional(),
  width_dimension: z.number().nullable().optional(),
  length_dimension: z.number().nullable().optional(),
  image_url: z.string().nullable().optional(),
  calculated_mrp: z.number().nullable().optional(),
  landing_price: z.number().nullable().optional(),
  cogs: z.number().nullable().optional(),
  description: z.string().nullable().optional(),
  remark: z.string().nullable().optional(),
  requires_barcode_sku: z.boolean().nullable().optional(),
  requires_dimensions: z.boolean().nullable().optional(),
  vendor_lead_time: z.number().nullable().optional(),
  moq: z.number().nullable().optional(),
  status: z.string().nullable().optional(),
  type: z.string().nullable().optional(),
  value: z.string().nullable().optional(),
  utilization: z.string().nullable().optional(),
  min_stock: z.number().nullable().optional(),
  max_stock: z.number().nullable().optional(),
  available_stock: z.number().nullable().optional(),
  daily_run_rate: z.number().nullable().optional(),
  stock_updated_at: z.string().nullable().optional(),

  min_batch_qty: z
    .number()
    .min(1, "Batch size must be at least 1")
    .nullable()
    .optional(),
  created_in_vinculum: z.boolean().nullable().optional(),
  created_in_tally: z.boolean().nullable().optional(),
  is_product_approved: z.boolean().nullable().optional(),
  is_bom_approved: z.boolean().nullable().optional(),
});

const bomingSchema = z.object({
  id: z.number().optional(),

  product_id: z.number().optional(),
  image_url: z.string().optional(),
  sku: z.string().optional(),
  unit_of_measure: z.string().optional(),
});

interface productBomingEditing {
  bomingSkus: ProductBombingSku[];
  bombingMessage: MessageState | null;
  isLoadingSkus: boolean;
  handleBombingFormChange: (key: string, value: any) => void;
}

type ProductForm = z.infer<typeof productSchema>;

type bomingForm = z.infer<typeof bomingSchema>;

function ProductViewPage(productBomingEditing: productBomingEditing) {
  const router = useRouter();
  const params = useParams();
  const productParamsid = params?.id as string;
  const id = Number(productParamsid);

  // Loaded dropdowns
  let { globalhsnCodes, globalclassifications } = useProductDropdownStore();

  const [product, setProduct] = useState<any | null>(null);
  const defaultFormState: ProductForm = {
    sku: "",
    fnsku: "",
    id: id,
    main_product_type_id: null,
    name: "",
    category: 0,
    sub_category: 0,
    rm_category_id: null,
    rm_type: "",
    rm_shape: "",
    rm_bin: "",
    barcode: "",
    asin: "",
    blinkit_item_code: "",
    myntra_style_id: "",
    nykaa_style_id: "",
    nykaa_fashion_style_id: "",
    color: "",
    size: 0,
    hsn: 0,
    tagIds: [],
    preferred_vendor_ids: [],
    owner: null,
    unit_of_measure: "",
    classification: 0,
    material: "",
    weight: 0,
    height_dimension: 0,
    width_dimension: 0,
    length_dimension: 0,
    image_url: "",
    calculated_mrp: 0,
    cop: 0,
    mrp: 0,
    landing_price: 0,
    cogs: 0,
    asp: 0,
    description: "",
    remark: "",
    vendor_lead_time: 0,
    moq: 0,
    status: "",
    type: "",
    value: "LOW",
    utilization: "LOW",
    min_stock: 5,
    max_stock: 10,
    available_stock: 0,
    daily_run_rate: 0,
    stock_updated_at: null,
    min_batch_qty: 1,
    created_in_vinculum: false,
    created_in_tally: false,
    is_product_approved: false,
    is_bom_approved: false,
  };

  const bomingFormState: bomingForm = {
    id: 0,

    product_id: id,
    image_url: "",
    sku: "",
    unit_of_measure: "",
  };

  const [bomingSkus, setBombingSkus] = useState<any[]>([]);
  const [isLoadingSkus, setIsLoadingSkus] = useState(false);
  const [bombingMessage, setBombingMessage] = useState<
    | {
        type: string;
        text: string;
      }
    | undefined
  >(undefined);

  // BOM form state is driven by productBombingData
  const [bombingFormState, setBombingFormState] = useState<{
    bombingData: ProductBombingSku[];
  }>({
    bombingData: [],
  });

  const validationToken = useStore((state) => state.validationToken);
  const role = useStore((state) => state.user?.role);
  const [formState, setFormState] = useState<ProductForm>(defaultFormState);
  const [categories, setCategories] = useState<ProductCategory[]>([]);
  const [subCategories, setSubCategories] = useState([]);
  const [sizes, setSizes] = useState<ProductSize[]>([]);
  const [hsnCodes, setHsnCodes] = useState<any[]>([]);
  const [classifications, setClassifications] = useState<any[]>([]);
  const [selectedTags, setSelectedTags] = useState<number[]>([]);
  const [productTags, setProductTags] = useState<ProductTag[]>([]);
  const [allTags, setAllTags] = useState<ProductTag[]>([]);
  const [selectedOwner, setSelectedOwner] = useState<string | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [allVendors, setAllVendors] = useState<User[]>([]);
  const [procurementTypes, setProcurementTypes] = useState<ProcurementType[]>([]);
  const [dropdownsLoading, setDropdownsLoading] = useState(true);
  const [showPasteMessage, setShowPasteMessage] = useState(false);
  const imagePreviewRef = useRef<HTMLDivElement | null>(null);
  const [rawMaterialCategories, setRawMaterialCategories] = useState<
    ProductCategory[]
  >([]);
  // New state to hold product bombing data
  const [productBombingData, setProductBombingData] = useState<any[]>([]);
  const [mainProductTypes, setMainProductTypes] = useState<any[]>([]);

  const [isCarouselOpen, setIsCarouselOpen] = useState(false);
  const [carouselImages, setCarouselImages] = useState<string[]>([]);

  // Image Upload
  const [uploadingType, setUploadingType] = useState<"normal" | "final" | null>(
    null,
  );
  const isUploadingImages = uploadingType !== null;
  const [isDeletingImages, setIsDeletingImages] = useState(false);
  const [isLoadingImages, setIsLoadingImages] = useState(false);
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [imagePreviewUrls, setImagePreviewUrls] = useState<string[]>([]);
  const [showImageManager, setShowImageManager] = useState(false);
  const [productImages, setProductImages] = useState<string[]>([]);

  const [isCreatingBoming, setIsCreatingBoming] = useState(false);
  const [newBom, setNewBom] = useState({
    sku: "",
    unit_of_measure: "",
    quantity: 0,
    imageUrls: "",
  });
  const canEditOrDelete = role === 1 || role === 7 || role === 2;

  const [bomLoading, setBomLoading] = useState(false);
  const [bomLoadFailed, setBomLoadFailed] = useState(false);
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);

  const [editSaving, setEditSaving] = useState(false);
  const [approvalSaving, setApprovalSaving] = useState(false);

  const [productFiles, setProductFiles] = useState<
    { filename: string; url: string; onedrive_id: string }[]
  >([]);

  const [isUploadingFile, setIsUploadingFile] = useState(false);

  useEffect(() => {
    const loadSkus = async () => {
      setIsLoadingSkus(true);
      try {
        const fetchedSkus = await ProductBomingService.getBomingskus(
          product?.is_bundle,
        );
        setBombingSkus(fetchedSkus);
        setBombingMessage({
          type: "success",
          text: "SKU list loaded successfully.",
        });
      } catch (err) {
        console.error("Failed to fetch SKUs:", err);
        setBombingMessage({ type: "error", text: "Failed to load SKU list." });
      } finally {
        setIsLoadingSkus(false);
      }
    };

    if (product) {
      loadSkus();
    }
  }, [product?.is_bundle]);

  useEffect(() => {
    if (productBombingData?.length) {
      setBombingFormState({ bombingData: productBombingData });
    } else {
      setBombingFormState({ bombingData: [] });
    }
  }, [productBombingData]);

  const handleSkuBombingChange = (selectedValues: any) => {
    const options = selectedValues?.map((item: any) => item.value);
    handleBombingFormChange("selectedSkus", options);

    if (options.length > 0) {
      const firstSelectedSku = bomingSkus.find((sku) => sku.sku === options[0]);
      if (firstSelectedSku) {
        handleBombingFormChange("unitOfMeasure", firstSelectedSku.unit_of_measure);
      }
    } else {
      handleBombingFormChange("unitOfMeasure", "");
    }
  };

  const handleSkuBombingChangeWithTable = (selectedItems: any) => {
    // The previous implementation used a flat array of SKUs.
    // The new approach will use an array of objects for better data handling.

    // Get the current selected SKUs from the multi-select
    const currentSelectedSkus = selectedItems.map((item: any) => item.value);

    // Filter out SKUs that are no longer selected
    // The fix: Use the logical OR operator (||) to provide a default empty array
    // if bombingFormState.bombingData is undefined.
    const newBombingData = (bomingFormState.bombingData || []).filter((item) =>
      currentSelectedSkus.includes(item.sku),
    );

    // Add any new SKUs that were just selected
    currentSelectedSkus.forEach((sku: any) => {
      if (!newBombingData.find((item) => item.sku === sku)) {
        const selectedSkuData = bomingSkus.find((item) => item.sku === sku);
        if (selectedSkuData) {
          newBombingData.push({
            sku: sku,
            unit_of_measure: selectedSkuData.unit_of_measure,
            quantity: 0,
            image_url: selectedSkuData.image_url,
            type: selectedSkuData.type,
          });
        }
      }
    });

    // Call the original handler to update the form state with the new array
    const handleBombingFormChange = (field: string, value: any) => {
      if (field === "bombingData") {
        setBombingFormState((prev) => ({ ...prev, bombingData: value }));
      }
    };

    handleSkuBombingChange(selectedItems); // Update the selected SKUs in the parent state
  };

  // New handler to update the quantity for a specific SKU in the table
  const handleQuantityChange = (skuToUpdate: any, newQuantity: any) => {
    const updatedBombingData = bombingFormState.bombingData.map((item: any) =>
      item.sku === skuToUpdate ? { ...item, quantity: Number(newQuantity) } : item,
    );
    handleBombingFormChange("bombingData", updatedBombingData);
  };

  const formFieldConfigs = [
    { name: "sku", label: "SKU", type: "text" },
    { name: "fnsku", label: "FNSKU(amazon)", type: "text" },
    { name: "name", label: "Name", type: "text" },
    { name: "description", label: "Description", type: "textarea" },
    { name: "barcode", label: "EAN(barcode)", type: "text" },
    { name: "asin", label: "ASIN(Amazon)", type: "text" },
    { name: "blinkit_item_code", label: "Blinkit Item Code", type: "text" },
    { name: "myntra_style_id", label: "Myntra Style Code", type: "text" },
    { name: "nykaa_style_id", label: "Nykaa Style Code", type: "text" },
    {
      name: "nykaa_fashion_style_id",
      label: "Nykaa Fashion Style Code",
      type: "text",
    },
    { name: "color", label: "Color", type: "text" },
    { name: "calculated_mrp", label: "Calcauated Mrp", type: "number" },
    { name: "mrp", label: "Mrp", type: "number" },
    { name: "cop", label: "COP", type: "number" },
    { name: "competitor_price", label: "Competitor Price", type: "number" },
    { name: "min_launch_qty", label: "Min Launch Qty", type: "number" },
    { name: "landing_price", label: "Langing Price", type: "number" },
    { name: "cogs", label: "Cogs", type: "number" },
    { name: "asp", label: "ASP", type: "number" },
    {
      name: "unit_of_measure",
      label: "Unit of Measure",
      type: "select",
      options: ["Grms", "kg", "Mtr", "Nos", "PCS", "Set"],
    },
    { name: "material", label: "Material", type: "text" },
    { name: "rm_type", label: "RM Type", type: "text" },
    { name: "rm_shape", label: "RM Shape", type: "text" },
    { name: "rm_bin", label: "RM Bin", type: "text" },
    { name: "weight", label: "Weight (Grms)", type: "number" },
    { name: "height_dimension", label: "Height (cm)", type: "number" },
    { name: "width_dimension", label: "Width (cm)", type: "number" },
    { name: "length_dimension", label: "Length (cm)", type: "number" },
    { name: "remark", label: "Remark", type: "text" },
    { name: "vendor_lead_time", label: "Vendor lead time", type: "number" },
    { name: "moq", label: "MOQ", type: "number" },
    { name: "min_stock", label: "Min Stock", type: "number" },
    { name: "max_stock", label: "Max Stock", type: "number" },
    { name: "available_stock", label: "Available Stock", type: "number" },
    { name: "daily_run_rate", label: "Daily Run Rate (DRR)", type: "number" },
    { name: "min_batch_qty", label: "Min Batch Size (MFG)", type: "number" },
  ];

  // Status
  const statusOptions = [
    { id: "active", name: "Active" },
    { id: "inactive", name: "Inactive" },
    { id: "discontinued", name: "Discontinued" },
  ];
  const typeOptions = [
    { id: "finished_goods", name: "Finished Goods" },
    { id: "raw_material", name: "Raw Material" },
    { id: "packaging", name: "Packaging" },
    { id: "semi_finished", name: "Semi Finished(WIP)" },
  ];
  const valueOptions = [
    { id: "HIGH", name: "High" },
    { id: "LOW", name: "Low" },
  ];
  const utilizationOptions = [
    { id: "HIGH", name: "High" },
    { id: "LOW", name: "Low" },
  ];

  const isUserValid = async () => {
    setLoading(true);
    const valid = await validationToken();
    if (!valid) {
      router.push("/auth/login");
      return;
    }
    setLoading(false);
  };
  useEffect(() => {
    isUserValid();
  }, []);

  const selectedMainProductType = (mainProductTypes || []).find(
    (t: any) =>
      t.id === (formState.main_product_type_id ?? product?.main_product_type_id),
  );

  const selectedCategory: any = (categories || []).find(
    (cat: any) => cat.id === product?.category,
  );
  const selectedRMCategory: any = (rawMaterialCategories || []).find(
    (rm) => rm.id === product?.rm_category_id,
  );
  const selectedSubcategory: any = (subCategories || []).find(
    (sub: any) => sub.id === product?.sub_category,
  );
  const selectedSize: any = (sizes || []).find((s: any) => s.id === product?.size);
  const selectedHsn: any = (hsnCodes || []).find((h: any) => h.id === product?.hsn);
  const selectedClassification: any = (classifications || []).find(
    (c: any) => c.id === product?.classification,
  );
  const selectedType: any = (typeOptions || []).find(
    (t: any) => t.id == product?.type,
  );
  const selectedStatus: any = (statusOptions || []).find(
    (s: any) => s.id == product?.status,
  );

  const [isDragging, setIsDragging] = useState(false);

  // as we have shopify urls and not local endpoints
  // const getFullImageUrl = (path: string) => `${OpenAPI.BASE}${path}`;
  const getFullImageUrl = (path: string) => `${path}`;
  const normalImageUrls = product?.image_url
    ? product.image_url
        .split(",")
        .filter((path: string) => path.trim() !== "")
        .map((path: string) => getFullImageUrl(path.trim()))
    : [];

  const finalImageUrls = product?.final_image_url
    ? product.final_image_url
        .split(",")
        .filter((path: string) => path.trim() !== "")
        .map((path: string) => getFullImageUrl(path.trim()))
    : [];

  const imageUrls = Array.from(new Set([...normalImageUrls, ...finalImageUrls]));

  // Load dropdowns of the product
  const loadDropdowns = async () => {
    setDropdownsLoading(true);
    if (globalhsnCodes.length == 0) {
      const [hsn_res, cls_res] = await Promise.all([
        HsnCodesService.getCodes(),
        ProductClassificationsService.getClassifications(),
      ]);
      globalhsnCodes = hsn_res;
      globalclassifications = cls_res;
    }

    try {
      const [cats, rmCats, szs, vendors, procurementTypes, mainTypes] =
        await Promise.all([
          ProductCategoriesService.getProductCategories(),
          ProductCategoriesService.getRawMaterialCategories(),
          ProductSizesService.getSizes(),
          UsersService.getAllVendors(), // Fetch vendors
          ProcurementTypesService.getProcurementTypes(),
          MainProductTypeService.getAll(),
        ]);
      setCategories(cats || []);
      setRawMaterialCategories(rmCats || []);
      setSizes(szs || []);
      setHsnCodes(globalhsnCodes || []);
      setClassifications(globalclassifications || []);
      setAllVendors(vendors || []); // Set vendors
      setProcurementTypes(procurementTypes || []);
      setMainProductTypes(mainTypes || []);
      console.log("Dropdowns loaded successfully", {
        categories: cats,
        rawMaterialCategories: rmCats,
        sizes: szs,
        hsnCodes: globalhsnCodes,
        classifications: globalclassifications,
        vendors: vendors,
        procurementTypes: procurementTypes,
      });
    } catch (error) {
      console.error("Failed to load dropdowns", error);
      toast.error("Failed to load form options.");
    } finally {
      setDropdownsLoading(false); // Finish loading
    }
  };

  const handleOpenCarousel = (imageUrlsString: string) => {
    // 1. Split the string by the comma to get an array of URL strings.
    // 2. Use .map() to trim any whitespace from each URL.
    const urls = imageUrlsString.split(",")?.map((url) => url.trim());

    // Pass the entire array to the state.
    setCarouselImages(urls);
    setIsCarouselOpen(true);
  };

  const handleImageAreaClick = () => {
    imagePreviewRef.current?.focus();
  };

  // web cameara images
  const [showCamera, setShowCamera] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    if (showCamera) {
      navigator.mediaDevices
        .getUserMedia({ video: true })
        .then((stream) => {
          if (videoRef.current) {
            videoRef.current.srcObject = stream;
          }
        })
        .catch((err) => {
          console.error("Error accessing webcam:", err);
          toast.error("Unable to access webcam");
          setShowCamera(false);
        });
    } else {
      stopCamera();
    }
  }, [showCamera]);

  const stopCamera = () => {
    if (videoRef.current && videoRef.current.srcObject) {
      const stream = videoRef.current.srcObject as MediaStream;
      stream.getTracks().forEach((track) => track.stop());
      videoRef.current.srcObject = null;
    }
    setShowCamera(false);
  };

  const capturePhoto = () => {
    if (!videoRef.current) return;
    const canvas = document.createElement("canvas");
    canvas.width = videoRef.current.videoWidth;
    canvas.height = videoRef.current.videoHeight;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.drawImage(videoRef.current, 0, 0);
      canvas.toBlob(
        (blob) => {
          if (blob) {
            const file = new File([blob], `photo-${Date.now()}.jpg`, {
              type: "image/jpeg",
            });
            handleFiles([file]); // Use your new reusable handler // reuse existing handler
            stopCamera();
          }
        },
        "image/jpeg",

        0.95,
      );
    }
  };

  // Image management functions using your existing ProductsImageService
  const loadProductImages = async () => {
    if (!id) return;

    setIsLoadingImages(true);
    try {
      const response = await ProductsImageService.getProductImageImages(id);
      console.log("API raw response:", response);

      if (response && response.image_urls) {
        setProductImages(response.image_urls);
        console.log(response.image_urls, "image response ,,,, jjj");
      } else {
        setProductImages([]);
      }
    } catch (error: any) {
      console.warn("Failed to load product images:", error);
      // Fallback to product.image_url if the API call fails
      const fallbackUrls =
        product?.image_url && product.image_url.trim() !== ""
          ? product.image_url
              .split(",")
              .filter((path: string) => path && path.trim() !== "")
          : [];
      setProductImages(fallbackUrls);
    } finally {
      setIsLoadingImages(false);
    }
  };
  const handleApproveBom = async () => {
    try {
      await ProductBomingService.approveBom(Number(product.id));

      toast.success("BOM approved successfully");

      setFormState((prev) => ({
        ...prev,
        is_bom_approved: true,
      }));

      // optional reload
      await loadProductBombingData(Number(product.id));
    } catch (error) {
      console.error(error);

      toast.error("Failed to approve BOM");
    }
  };

  const processImage = async (file: File): Promise<File> => {
    const options = {
      maxWidthOrHeight: 1600,
      maxSizeMB: 1,
      useWebWorker: true,
      fileType: "image/jpeg",
    };

    const compressedFile = await imageCompression(file, options);
    return new File([compressedFile], file.name.replace(/\.\w+$/, ".jpg"), {
      type: "image/jpeg",
    });
  };
  const handleFiles = useCallback(
    async (files: File[]) => {
      if (files.length === 0) return;

      const currentImageCount = productImages.length;
      if (currentImageCount + files.length > 5) {
        toast.error("You can upload up to 5 images per product");
        return;
      }

      const maxSize = 5 * 1024 * 1024; // 5MB
      if (files.some((file) => file.size > maxSize)) {
        toast.error("Each file must be smaller than 5MB");
        return;
      }

      // Filter for valid image types
      const imageFiles = files.filter((file) => file.type.startsWith("image/"));
      if (imageFiles.length !== files.length) {
        toast.error("Some files were not valid images and were ignored.");
      }

      if (imageFiles.length === 0) return;

      // We should process and upload right away, or just set as preview?
      // Your original code sets them as previews, so we'll stick to that.
      try {
        const processedFiles = await Promise.all(imageFiles?.map(processImage));

        // Append to existing selected files and previews
        setSelectedFiles((prevFiles) => [...prevFiles, ...processedFiles]);
        setImagePreviewUrls((prevUrls) => [
          ...prevUrls,
          ...processedFiles.map((file) => URL.createObjectURL(file)),
        ]);
      } catch (err) {
        console.error("Error processing images:", err);
        toast.error("There was an error processing your images.");
      }
    },
    [productImages.length, processImage],
  );

  const handleFileSelect = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files || []);
    if (files.length === 0) return;

    const currentImageCount = productImages.length;
    if (currentImageCount + files.length > 5) {
      toast.error("You can upload up to 5 images per product");
      return;
    }

    const maxSize = 5 * 1024 * 1024;
    if (files.some((file) => file.size > maxSize)) {
      toast.error("Each file must be smaller than 5MB");
      return;
    }

    const processedFiles = await Promise.all(files?.map(processImage));

    setSelectedFiles(processedFiles);
    setImagePreviewUrls(processedFiles.map((file) => URL.createObjectURL(file)));
  };

  const uploadImages = async (type: "normal" | "final" = "normal") => {
    if (selectedFiles.length === 0) return;

    if (type === "final" && selectedFiles.length !== 2) {
      toast.error("You must upload exactly 2 images for Final Images");
      return;
    }

    setUploadingType(type);
    try {
      // Convert File[] to Blob[] as required by your service
      const blobs: Blob[] = selectedFiles?.map((file) => file as Blob);

      // Use your existing ProductsImageService
      const response = await ProductsImageService.postProductImageImages(
        id,
        blobs,
        type,
      );

      if (response && response.image_urls) {
        toast.success(`${response.image_urls.length} images uploaded successfully`);

        // Reload product images
        await loadProductImages();

        // Reload product data to get updated image URLs in the main product object
        const updatedProduct = await ProductsService.getProductGet(id);
        setProduct(updatedProduct);
        setFormState((prev: any) => ({
          ...prev,
          image_url: updatedProduct.image_url,
          final_image_url: updatedProduct.final_image_url,
        }));

        // Clear selected files and previews
        setSelectedFiles([]);
        setImagePreviewUrls([]);

        // Clear the file input
        const fileInput = document.getElementById(
          "image-upload",
        ) as HTMLInputElement;
        if (fileInput) fileInput.value = "";
      }
    } catch (error: any) {
      console.error("Error uploading images:", error);
      toast.error(error.message || "Failed to upload images. Please try again.");
    } finally {
      setUploadingType(null);
    }
  };
  const handlePaste = useCallback(
    (event: ClipboardEvent) => {
      if (!event.clipboardData?.files) return;

      const files = Array.from(event.clipboardData.files);
      const imageFiles = files.filter((file) => file.type.startsWith("image/"));

      if (imageFiles.length > 0) {
        event.preventDefault(); // Stop the browser from its default paste action
        toast.success(`${imageFiles.length} image(s) pasted!`);

        // Use your existing reusable 'handleFiles' function
        handleFiles(imageFiles);

        // Hide the "Paste here" message after success
        setShowPasteMessage(false);
      }
    },
    [handleFiles],
  ); // This callback depends on your 'handleFiles' function

  const cancelImageSelection = () => {
    setSelectedFiles([]);
    setImagePreviewUrls([]);

    // Clear the file input
    const fileInput = document.getElementById("image-upload") as HTMLInputElement;
    if (fileInput) fileInput.value = "";
  };
  const handleDragEnter = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true); // Keep it true while dragging over
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);

    const files = Array.from(e.dataTransfer.files || []);
    if (files.length > 0) {
      handleFiles(files);
    }
  };

  const removeImagePreview = (index: number) => {
    const newFiles = selectedFiles.filter((_, i) => i !== index);
    const newPreviews = imagePreviewUrls.filter((_, i) => i !== index);

    setSelectedFiles(newFiles);
    setImagePreviewUrls(newPreviews);
  };

  const deleteAllImages = async () => {
    setIsDeletingImages(true);
    try {
      await ProductsImageService.deleteProductImages(id);

      // Update both the product images state and the main product object
      setProductImages([]);
      const updatedProduct = { ...product, image_url: null };
      setProduct(updatedProduct);
      setFormState(updatedProduct);

      toast.success("All images deleted successfully");
    } catch (error: any) {
      console.error("Error deleting images:", error);
      toast.error(error.message || "Failed to delete images");
    } finally {
      setIsDeletingImages(false);
    }
  };

  const refreshImages = async () => {
    await loadProductImages();
    toast.success("Images refreshed");
  };

  const loadProductTags = async (productId: number) => {
    try {
      const response = await ProductTagsService.getProductTagList(productId);

      if (response && Array.isArray(response.tags)) {
        setProductTags(response.tags);
        const tagIds = response.tags?.map((tag: any) => tag.id);
        setSelectedTags(tagIds);
        const initialOwners = response.tags
          .map((tag) => tag.owners)
          .filter(Boolean) // Remove any null or empty owners
          .join(", ");
        setSelectedOwner(initialOwners);
        setFormState((prev: any) => ({
          ...prev,
          tagIds: tagIds,
          owner: initialOwners,
        }));
      }
    } catch (error) {
      console.error("Failed to load product tags", error);
      const message = error instanceof Error ? error.message : "Unknown error";
      toast.error(`Failed to load product tags: ${message}`);
      setProductTags([]);
      setSelectedTags([]);
      setSelectedOwner(null);
    }
  };

  // New function to load the BOM data
  const loadProductBombingData = async (productId: number) => {
    try {
      setBomLoading(true);
      setBomLoadFailed(false);
      const data = await ProductBomingService.getNewBomingByProductId(productId);
      setProductBombingData(data || []);
      setExpandedRows({});
      setChildBomMap({});
      setIsAllExpanded(false);
      console.log(data);
    } catch (error) {
      console.error("Failed to load product BOM data", error);
      const message = error instanceof Error ? error.message : "Unknown error";
      toast.error(`Failed to load product BOM data: ${message}`);
      setProductBombingData([]);
      setBomLoadFailed(true);
    } finally {
      setBomLoading(false);
    }
  };

  {
    bomLoading && (
      <div className="flex items-center gap-2 text-sm text-gray-600 dark:text-gray-300 py-3">
        <Loader2 className="animate-spin w-5 h-5 text-primary" />
        Loading BOM...
      </div>
    );
  }

  const [expandedRows, setExpandedRows] = useState<Record<string, boolean>>({});

  const [childBomMap, setChildBomMap] = useState<Record<number, any[]>>({});
  const [loadingChildBom, setLoadingChildBom] = useState<Record<number, boolean>>(
    {},
  );
  const [isExpandingAll, setIsExpandingAll] = useState(false);
  const [isAllExpanded, setIsAllExpanded] = useState(false);

  const toggleExpandBom = async (componentId: number, rowKey: string) => {
    const nextState = !expandedRows[rowKey];
    setExpandedRows((prev) => ({
      ...prev,
      [rowKey]: nextState,
    }));

    // already loaded or collapsing
    if (!nextState || childBomMap[componentId]) {
      return;
    }

    try {
      setLoadingChildBom((prev) => ({ ...prev, [componentId]: true }));
      const data = await ProductBomingService.getNewBomingByProductId(componentId);

      setChildBomMap((prev) => ({
        ...prev,
        [componentId]: data || [],
      }));
    } catch (error) {
      console.error("Failed to load child BOM", error);
      toast.error("Failed to load child BOM");
    } finally {
      setLoadingChildBom((prev) => ({ ...prev, [componentId]: false }));
    }
  };

  const toggleExpandAll = async () => {
    if (isAllExpanded) {
      setExpandedRows({});
      setIsAllExpanded(false);
      return;
    }

    setIsExpandingAll(true);
    try {
      const newChildBomMap = { ...childBomMap };
      const newExpandedRows = { ...expandedRows };

      let currentLevelNodes: any[] = [...productBombingData];
      let currentPrefixes: string[] = productBombingData.map(
        (item, i) => `root-${item.component_id || item.id}-${item.sku}-${i}`,
      );
      let depth = 1;

      while (currentLevelNodes.length > 0 && depth < 10) {
        const nodesToFetch = currentLevelNodes.filter(
          (n) =>
            n.has_child_bom && n.component_id && !newChildBomMap[n.component_id],
        );

        const uniqueIdsToFetch = Array.from(
          new Set(nodesToFetch.map((n) => n.component_id)),
        );
        if (uniqueIdsToFetch.length > 0) {
          const results = await Promise.all(
            uniqueIdsToFetch.map((id) =>
              ProductBomingService.getNewBomingByProductId(id)
                .then((data) => ({ id, data }))
                .catch(() => ({ id, data: [] })),
            ),
          );
          for (const res of results) {
            newChildBomMap[res.id] = res.data;
          }
        }

        let nextLevelNodes: any[] = [];
        let nextPrefixes: string[] = [];

        for (let i = 0; i < currentLevelNodes.length; i++) {
          const node = currentLevelNodes[i];
          const prefix = currentPrefixes[i];
          if (node.has_child_bom && node.component_id) {
            newExpandedRows[prefix] = true;
            const children = newChildBomMap[node.component_id] || [];
            for (let j = 0; j < children.length; j++) {
              const child = children[j];
              const childPrefix = `${prefix}-${child.component_id || child.id}-${
                child.sku
              }-${j}`;
              nextLevelNodes.push(child);
              nextPrefixes.push(childPrefix);
            }
          }
        }

        currentLevelNodes = nextLevelNodes;
        currentPrefixes = nextPrefixes;
        depth++;
      }

      setChildBomMap(newChildBomMap);
      setExpandedRows(newExpandedRows);
      setIsAllExpanded(true);
    } catch (error) {
      console.error("Failed to expand all BOM levels", error);
      toast.error("Failed to expand all BOM levels");
    } finally {
      setIsExpandingAll(false);
    }
  };

  const renderBomRows = (
    items: any[],
    depth: number = 1,
    parentKey: string = "root",
  ) => {
    return items.map((item, index) => {
      const componentId = item.component_id || item.id;
      const rowKey = `${parentKey}-${componentId}-${item.sku}-${index}`;
      const isExpanded = !!expandedRows[rowKey];
      const isLoading = !!loadingChildBom[componentId];
      const children = childBomMap[componentId];
      const hasChildren = item.has_child_bom;

      return (
        <React.Fragment key={rowKey}>
          <TableRow className={depth > 1 ? "bg-muted/20 hover:bg-muted/40" : ""}>
            {/* SKU COLUMN */}
            <TableCell className="py-2.5">
              <div
                className="flex items-center gap-1.5"
                style={{
                  paddingLeft: `${(depth - 1) * 20}px`,
                }}
              >
                {/* EXPAND BUTTON */}
                {hasChildren ? (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-6 w-6 p-0 hover:bg-muted text-muted-foreground hover:text-foreground shrink-0"
                    onClick={() => toggleExpandBom(componentId, rowKey)}
                    disabled={isLoading}
                  >
                    {isLoading ? (
                      <Loader2 className="h-3 w-3 animate-spin text-primary" />
                    ) : (
                      <span className="font-bold text-xs leading-none">
                        {isExpanded ? "−" : "+"}
                      </span>
                    )}
                  </Button>
                ) : (
                  <div className="w-6 shrink-0" />
                )}

                {depth > 1 && (
                  <span className="text-muted-foreground text-xs select-none mr-1">
                    ↳
                  </span>
                )}

                {/* SKU & NAME */}
                <div className="flex flex-col min-w-0">
                  <span className="font-medium text-sm leading-tight">
                    {item.sku}
                  </span>
                  {item.name && (
                    <span
                      className="text-xs text-muted-foreground truncate max-w-[280px]"
                      title={item.name}
                    >
                      {item.name}
                    </span>
                  )}
                </div>
              </div>
            </TableCell>

            {/* LEVEL */}
            <TableCell className="py-2.5">
              <span className="text-[10px] bg-muted px-1.5 py-0.5 rounded text-muted-foreground font-mono font-medium">
                L-{depth}
              </span>
            </TableCell>

            {/* UOM */}
            <TableCell className="py-2.5 text-xs">
              {item.unit_of_measure || "N/A"}
            </TableCell>

            {/* QTY */}
            <TableCell className="py-2.5 font-mono text-xs">
              {item.quantity}
            </TableCell>

            {/* PREVIOUS PURCHASE RATE */}
            <TableCell className="py-2.5 text-xs font-mono">
              {item.is_procured ? (
                item.previous_purchase_rate !== null &&
                item.previous_purchase_rate !== undefined ? (
                  <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                    ₹
                    {Number(item.previous_purchase_rate).toLocaleString("en-IN", {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 4,
                    })}
                  </span>
                ) : (
                  <span className="text-muted-foreground">—</span>
                )
              ) : (
                <span className="text-muted-foreground">—</span>
              )}
            </TableCell>

            {/* TOTAL COST (BOM QTY * PURCHASE RATE) */}
            <TableCell className="py-2.5 text-xs font-mono">
              {item.is_procured &&
              item.previous_purchase_rate !== null &&
              item.previous_purchase_rate !== undefined ? (
                <span className="font-semibold text-foreground">
                  ₹
                  {(
                    Number(item.quantity || 0) * Number(item.previous_purchase_rate)
                  ).toLocaleString("en-IN", {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 4,
                  })}
                </span>
              ) : (
                <span className="text-muted-foreground">—</span>
              )}
            </TableCell>

            {/* IMAGE */}
            <TableCell className="py-2.5">
              {item.image_url ? (
                <img
                  src={item.image_url}
                  alt={item.sku}
                  className="w-10 h-10 object-cover cursor-pointer rounded-md border"
                  onClick={() => handleOpenCarousel(item.image_url)}
                  onError={(e) => {
                    e.currentTarget.src =
                      "https://placehold.co/48x48/e2e8f0/7b7b7b?text=N/A";
                  }}
                />
              ) : (
                <div className="w-10 h-10 bg-gray-200 dark:bg-gray-800 flex items-center justify-center rounded-md text-xs text-gray-500">
                  N/A
                </div>
              )}
            </TableCell>
          </TableRow>

          {/* NESTED CHILDREN (RECURSIVE) */}
          {isExpanded &&
            children &&
            children.length > 0 &&
            renderBomRows(children, depth + 1, rowKey)}

          {isExpanded && children && children.length === 0 && !isLoading && (
            <TableRow className="bg-muted/10">
              <TableCell
                colSpan={7}
                className="text-xs text-muted-foreground italic py-2"
                style={{ paddingLeft: `${depth * 20 + 24}px` }}
              >
                No child components found.
              </TableCell>
            </TableRow>
          )}
        </React.Fragment>
      );
    });
  };

  // Listen for paste events to upload images
  // This useEffect binds the paste listener to your specific image div
  useEffect(() => {
    // Get the DOM element from the ref
    const currentRef = imagePreviewRef.current;

    // Type assertion to treat handlePaste as a generic EventListener
    const pasteListener = handlePaste as EventListener;

    const handleFocus = () => setShowPasteMessage(true);
    const handleBlur = () => setShowPasteMessage(false);

    if (currentRef) {
      // Add the paste listener directly to this div
      currentRef.addEventListener("paste", pasteListener);

      // Show message on focus
      currentRef.addEventListener("focus", handleFocus);

      // Hide message on blur (when user clicks away)
      currentRef.addEventListener("blur", handleBlur);
    }

    // Cleanup function to remove listeners
    return () => {
      if (currentRef) {
        currentRef.removeEventListener("paste", pasteListener);
        currentRef.removeEventListener("focus", handleFocus);
        currentRef.removeEventListener("blur", handleBlur);
      }
    };
  }, [handlePaste]); // This effect re-runs if handlePaste ever changes

  useEffect(() => {
    if (!id) return;
    setLoading(true);

    const fetchData = async () => {
      try {
        const [productData, allTagsResponse] = await Promise.all([
          ProductsService.getProductGet(Number(id)),
          ProductTagsService.getProductTags(), // Fetch all tags for the dropdown
        ]);

        if (!productData) {
          router.replace("/404");
          return;
        }

        // 1. Create a single, complete state object first.
        const initialFormState = {
          ...productData, // Spread all properties from the fetched data
          rm_type: productData.rawmaterial_type || null,
          rm_shape: productData.shape_design || null,
          // 2. Map the vendor objects to an array of IDs for the form state.
          preferred_vendor_ids:
            productData.preferred_vendors?.map((vendor: any) => vendor.id) || [],
          procurement_type_ids:
            productData.procurement_types?.map((type: any) => type.id) || [],
        };

        // 3. Set both states just ONCE with the complete object.
        setProduct(initialFormState);
        setFormState(initialFormState);
        // --- END OF CORRECTION ---

        // Set all tags for the dropdown component
        if (allTagsResponse && Array.isArray(allTagsResponse.tags)) {
          setAllTags(allTagsResponse.tags);
        }

        await loadDropdowns();
        if (productData.category) {
          const subs = await ProductSubCategoriesService.postProductSubCategories(
            productData.category,
          );
          setSubCategories(subs || []);
        }

        await loadProductTags(id); // This will now also set the initial owner
        await loadProductBombingData(id);
      } catch (error) {
        console.error("Failed to load initial data", error);
        toast.error("Failed to load product data.");
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, [id]);

  // Fetch subcategories when category changes
  useEffect(() => {
    if (!formState?.category) return;
    ProductSubCategoriesService.postProductSubCategories(formState.category).then(
      (subs: any) => setSubCategories(subs || []),
    );
  }, [formState?.category]);

  const handleChange = (field: keyof ProductForm, value: any) => {
    if (field === "procurement_type_ids") {
      const selectedIds = value as number[];
      const procs = procurementTypes.filter((t) => selectedIds.includes(t.id));
      const hasBOM = procs.some((t) =>
        ["in-house", "job-work"].includes(t.name?.toLowerCase().trim()),
      );
      const classifName = hasBOM ? "bom" : "normal";
      const classifId =
        classifications.find((c) => c.name?.toLowerCase().trim() === classifName)
          ?.id || null;

      setFormState((prev: any) => ({
        ...prev,
        procurement_type_ids: selectedIds,
        classification: classifId,
      }));
      return;
    }
    setFormState((prev: any) => ({ ...prev, [field]: value }));
  };

  const checkStageReadiness = () => {
    if (!product || !formState)
      return { stage2Missing: [], isBarcodeMissing: false, isReadyForSync: false };

    const isFG =
      formState.type === "finished_goods" ||
      (typeof formState.type === "object" &&
        (formState.type as any)?.value === "finished_goods") ||
      String(formState.type || "").toLowerCase() === "finished_goods" ||
      String(formState.type || "").toLowerCase() === "finished goods";

    const selectedMainProductType = (mainProductTypes || []).find(
      (t: any) =>
        t.id === (formState.main_product_type_id ?? product?.main_product_type_id),
    );

    const needsApproval =
      isFG && selectedMainProductType?.is_finished_good_need_approval !== false;

    if (!needsApproval) {
      return { stage2Missing: [], isBarcodeMissing: false, isReadyForSync: true };
    }

    const isProcured = (formState.procurement_type_ids ?? []).some((id: number) => {
      const type = procurementTypes?.find((t: any) => t.id === id);
      return type?.name === "Procured" || id === 2;
    });

    const isInHouse = (formState.procurement_type_ids ?? []).some((id: number) => {
      const type = procurementTypes?.find((t: any) => t.id === id);
      return (
        type?.name === "In-House" ||
        type?.name === "Job-work" ||
        id === 1 ||
        id === 3
      );
    });

    const stage2Missing: string[] = [];
    if (!formState.name || !formState.description) stage2Missing.push("Name/Desc");
    if (!formState.mrp || !formState.asp || !formState.cop || !formState.cogs)
      stage2Missing.push("Pricing");
    if (formState.requires_dimensions !== false) {
      if (
        !formState.weight ||
        !formState.height_dimension ||
        !formState.length_dimension ||
        !formState.width_dimension
      )
        stage2Missing.push("Dimensions");
    }

    if (isInHouse && !formState.min_batch_qty) stage2Missing.push("Min Batch");

    if (!formState.hsn) stage2Missing.push("HSN");

    // Check BOM for In-House / Job Work
    const currentBomData =
      bombingFormState.bombingData && bombingFormState.bombingData.length > 0
        ? bombingFormState.bombingData
        : productBombingData || [];
    const hasBOM = currentBomData.length > 0;

    if (isInHouse && !hasBOM) {
      stage2Missing.push("BOM");
    }

    let isPackagingBomMissing = false;
    if (formState.is_bundle) {
      const hasPackagingBom = currentBomData.some((b: any) => {
        const itemType =
          b.type || bomingSkus?.find((s: any) => s.sku === b.sku)?.type || "";
        return String(itemType).toLowerCase() === "packaging";
      });
      if (!hasPackagingBom) {
        isPackagingBomMissing = true;
      }
    }

    const requiresBarcode = formState.requires_barcode_sku !== false;
    const isBarcodeMissing = requiresBarcode && !formState.barcode;

    const isReadyForSync =
      stage2Missing.length === 0 && !isBarcodeMissing && !isPackagingBomMissing;

    return {
      stage2Missing,
      isBarcodeMissing,
      isPackagingBomMissing,
      isReadyForSync,
    };
  };

  const userId = useStore((state) => state.user?.id);
  const [isTransferring, setIsTransferring] = useState(false);
  const canTransferToCommercial =
    (product?.main_product_type_id === 7 || product?.main_product_type_id === 3) &&
    (role === 1 ||
      role === 2 ||
      role === 7 ||
      userId === 14 ||
      userId === 16 ||
      userId === 466);

  const handleTransferToCommercial = async () => {
    try {
      setIsTransferring(true);
      const token = useStore.getState().token;
      const res = await fetch(
        `${process.env.NEXT_PUBLIC_API_BASE_URL}/product/transfer-to-commercial`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ id: product.id }),
        },
      );
      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        throw new Error(errorData.message || "Failed to create commercial product");
      }
      const data = await res.json();
      toast.success(data.message || "Successfully created Commercial SKU");
      const newId = data?.product?.id || data?.new_product_id;
      if (newId) {
        setTimeout(() => {
          router.push(`/product-master/products/${newId}`);
        }, 1200);
      } else {
        setTimeout(() => {
          window.location.reload();
        }, 1200);
      }
    } catch (e: any) {
      toast.error(e.message || "Failed to transfer product");
    } finally {
      setIsTransferring(false);
    }
  };

  const handleBombingFormChange = (field: string, value: any) => {
    if (field === "bombingData") {
      setBombingFormState((prev) => ({ ...prev, bombingData: value }));
    }
  };

  const handleEditToggle = () => setIsEditing(true);
  const handleCancel = () => {
    setFormState(product);
    loadProductTags(id);
    setIsEditing(false);
    loadProductBombingData(id); // reset BOM data too
  };

  const handleFileUpload = async (file: File) => {
    if (!file) return;

    setIsUploadingFile(true);

    try {
      const res = await ProductsService.uploadTechFile(
        product.id,
        file, // ✅ PASS FILE DIRECTLY
      );

      setProductFiles((prev) => [
        ...prev,
        {
          filename: res.file.filename,
          url: res.file.view_url,
          onedrive_id: res.file.onedrive_id,
        },
      ]);
    } catch (e) {
      toast.error("Failed to upload file");
    } finally {
      setIsUploadingFile(false);
    }
  };

  useEffect(() => {
    if (product?.techpack_pdf_url) {
      setProductFiles([
        {
          filename: product.techpack_pdf_filename,
          url: product.techpack_pdf_url,
          onedrive_id: product.techpack_pdf_onedrive_id,
        },
      ]);
    }
  }, [product]);

  const handleSave = async (forceApprove = false) => {
    if (bomLoading) {
      toast.error("Please wait for BOM data to finish loading.");
      return;
    }
    try {
      // If product is already approved, prevent saving if required fields are removed
      if (product.is_product_approved) {
        // Exclude the SKUs that are created before 5th June 2026
        const createdDate = (product as any).created_at
          ? new Date((product as any).created_at)
          : new Date(0);
        const cutoffDate = new Date("2026-06-05T00:00:00Z");

        if (createdDate >= cutoffDate) {
          const {
            isReadyForSync,
            stage2Missing,
            isBarcodeMissing,
            isPackagingBomMissing,
          } = checkStageReadiness();
          if (!isReadyForSync) {
            toast.error(
              `Approved products require all mandatory fields: ${[
                ...stage2Missing,
                isBarcodeMissing ? "Barcode" : "",
                isPackagingBomMissing ? "BOM Packaging Component" : "",
              ]
                .filter(Boolean)
                .join(", ")}`,
            );
            return;
          }
        }
      }

      if (forceApprove) {
        setApprovalSaving(true);
      } else {
        setEditSaving(true);
      }

      let autoUpdatedName = formState.name || "";

      if (product && autoUpdatedName) {
        // Check if explicitly monitored RM fields changed
        const rmFields = ["color", "rm_type", "rm_shape", "rm_category_id", "size"];
        let hasRMFieldChanged = false;

        rmFields.forEach((field) => {
          if (product[field] !== formState[field as keyof ProductForm]) {
            hasRMFieldChanged = true;
          }
        });

        // 1. Strictly rebuild the name if it's RM and those specific fields modified
        if (
          hasRMFieldChanged &&
          (autoUpdatedName.toUpperCase().includes("RM-") ||
            formState.type === "Raw Material" ||
            formState.type === "raw_material")
        ) {
          const colorStr = formState.color
            ? String(formState.color).trim().toUpperCase()
            : "";
          const rmTypeStr = formState.rm_type
            ? String(formState.rm_type).trim().toUpperCase()
            : "";
          const rmShapeStr = formState.rm_shape
            ? String(formState.rm_shape).trim().toUpperCase()
            : "";

          const rmCatObj = rawMaterialCategories?.find(
            (rm: any) => rm.id === formState.rm_category_id,
          );
          const rmCatStr = rmCatObj
            ? String(rmCatObj.code || rmCatObj.name || "")
                .trim()
                .toUpperCase()
            : "";

          const sizeObj = sizes?.find((s: any) => s.id === formState.size);
          const sizeStr = sizeObj
            ? String(sizeObj.name || "")
                .trim()
                .toUpperCase()
            : "";

          const parts = [
            "RM",
            colorStr,
            rmTypeStr,
            rmShapeStr,
            rmCatStr,
            sizeStr,
          ].filter((part) => part !== null && part !== undefined && part !== "");

          autoUpdatedName = parts.join("-");
        } else {
          // 2. Fallback smart replacer for non-RM products (like Finished Goods)
          const textReplacements: { oldStr: string; newStr: string }[] = [];

          const textFields = [
            "rm_type",
            "rm_shape",
            "color",
            "material",
            "rm_bin",
            "unit_of_measure",
            "sku",
          ];
          textFields.forEach((field) => {
            const oldVal = product[field];
            const newVal = formState[field as keyof ProductForm];
            if (oldVal && newVal && oldVal !== newVal) {
              textReplacements.push({
                oldStr: String(oldVal).trim(),
                newStr: String(newVal).trim(),
              });
            }
          });

          if (product.size !== formState.size) {
            const oldSizeObj = sizes?.find((s: any) => s.id === product.size);
            const newSizeObj = sizes?.find((s: any) => s.id === formState.size);
            if (oldSizeObj?.name && newSizeObj?.name) {
              textReplacements.push({
                oldStr: oldSizeObj.name,
                newStr: newSizeObj.name,
              });
            }
          }

          textReplacements.forEach(({ oldStr, newStr }) => {
            if (oldStr && newStr) {
              const escapedOldVal = oldStr.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
              const wordRegex = new RegExp(`\\b${escapedOldVal}\\b`, "i");

              const replaceFunc = (match: string) => {
                if (match === match.toUpperCase()) return newStr.toUpperCase();
                if (match === match.toLowerCase()) return newStr.toLowerCase();
                return newStr;
              };

              if (wordRegex.test(autoUpdatedName)) {
                autoUpdatedName = autoUpdatedName.replace(wordRegex, replaceFunc);
              } else {
                const fallbackRegex = new RegExp(escapedOldVal, "i");
                if (fallbackRegex.test(autoUpdatedName)) {
                  autoUpdatedName = autoUpdatedName.replace(
                    fallbackRegex,
                    replaceFunc,
                  );
                }
              }
            }
          });
        }
      }

      const sanitizedFormState = {
        ...formState,
        name: autoUpdatedName,
        color:
          typeof formState.color === "string"
            ? formState.color.toUpperCase()
            : formState.color,
        rm_type:
          typeof formState.rm_type === "string"
            ? formState.rm_type.toUpperCase()
            : formState.rm_type,
        rm_shape:
          typeof formState.rm_shape === "string"
            ? formState.rm_shape.toUpperCase()
            : formState.rm_shape,
        mrp: formState.mrp ?? 0,
        cop: formState.cop ?? 0,
        cogs: formState.cogs ?? 0,
        asp: formState.asp ?? 0,
        tagIds: selectedTags,
        owner: selectedOwner,
        preferred_vendor_ids: formState.preferred_vendor_ids ?? [],
        procurement_type_ids: formState.procurement_type_ids ?? [],
        is_product_approved: forceApprove
          ? true
          : formState.is_product_approved ?? false,
      };

      const parsedForm = productSchema.parse(sanitizedFormState);

      const adjustedForm = {
        id: Number(id),
        ...parsedForm,
        category: parsedForm.category ? String(parsedForm.category) : null,
        sub_category: parsedForm.sub_category
          ? String(parsedForm.sub_category)
          : null,
        rm_category_id: parsedForm.rm_category_id
          ? String(parsedForm.rm_category_id)
          : null,
        hsn: parsedForm.hsn ? String(parsedForm.hsn) : null,
        classification: parsedForm.classification
          ? String(parsedForm.classification)
          : null,
        size: parsedForm.size ? String(parsedForm.size) : null,
        status: parsedForm.status ? String(parsedForm.status) : null,
        type: parsedForm.type ? String(parsedForm.type) : null,
        competitor_price: formState.competitor_price,
        min_launch_qty: formState.min_launch_qty,
        imageUrls: productImages,
        is_bundle: formState.is_bundle,
        requires_barcode_sku: formState.requires_barcode_sku,
        requires_dimensions: formState.requires_dimensions,

        // ✅ THIS is the entire new contract
        // backend handles - create / update / delete using ID differential internally
        bombing: bombingFormState.bombingData,
      };

      const isEquivalent = (orig: any, newVal: any): boolean => {
        const isEmpty = (v: any) => v === null || v === undefined || v === "";
        if (isEmpty(orig) && isEmpty(newVal)) return true;

        if (Array.isArray(orig) && Array.isArray(newVal)) {
          if (orig.length !== newVal.length) return false;
          const usedIndices = new Set();
          return orig.every((o) => {
            const matchIndex = newVal.findIndex(
              (n, idx) => !usedIndices.has(idx) && isEquivalent(o, n),
            );
            if (matchIndex !== -1) {
              usedIndices.add(matchIndex);
              return true;
            }
            return false;
          });
        }

        if (
          typeof orig === "object" &&
          orig !== null &&
          typeof newVal === "object" &&
          newVal !== null
        ) {
          const keys = new Set([...Object.keys(orig), ...Object.keys(newVal)]);
          for (let key of keys) {
            if (!isEquivalent(orig[key], newVal[key])) return false;
          }
          return true;
        }

        return String(orig) === String(newVal);
      };

      // 1. Only save BOM if it was actually modified
      const isBomModified = !isEquivalent(
        bombingFormState.bombingData,
        productBombingData,
      );

      if (isBomModified) {
        await ProductBomingService.patchBomingEdit({
          product_id: id,
          bombing: bombingFormState.bombingData,
        });
      }

      // Calculate differential payload to prevent stale state overwrites
      const finalPayload: any = { id: Number(id) };

      Object.keys(adjustedForm).forEach((key) => {
        if (key === "id") return;

        const originalVal = (product as any)?.[key];
        const newVal = (adjustedForm as any)[key];

        if (!isEquivalent(originalVal, newVal)) {
          finalPayload[key] = newVal;
        }
      });

      // Always include approval flag if explicitly approving
      if (forceApprove) {
        finalPayload.is_product_approved = true;
      }

      // 2. Then save the product
      const updateRes = await ProductsService.patchProductEdit(finalPayload);

      const reloadedProduct = await ProductsService.getProductGet(id);
      await loadProductTags(id);
      await loadProductBombingData(id); // Reload BOM table

      const newFormState = {
        ...reloadedProduct,
        rm_type: reloadedProduct.rawmaterial_type || null,
        rm_shape: reloadedProduct.shape_design || null,
        preferred_vendor_ids:
          reloadedProduct.preferred_vendors?.map((vendor: any) => vendor.id) || [],
        procurement_type_ids:
          reloadedProduct.procurement_types?.map((type: any) => type.id) || [],
      };

      // 🌟 FIX 1B: Use the fresh data to update both states 🌟
      setProduct(newFormState as any);
      setFormState(newFormState as any); // This contains the fresh, saved is_bundle status

      setIsEditing(false);
      toast.success("Product and BOM saved successfully");
    } catch (err: any) {
      console.error("Failed to save product:", err);

      if (err instanceof ZodError) {
        toast.error("Validation failed. Please check the form for errors.");
      } else {
        toast.error(err.message || "Failed to save product");
      }
    } finally {
      setEditSaving(false);
      setApprovalSaving(false);
    }
  };

  const handleDelete = async () => {
    try {
      await ProductsImageService.deleteProductImages(id);
      await ProductsService.deleteProductDelete({ id });

      router.push("/product-master/products");
      toast.success("Product deleted successfully");
    } catch (error: any) {
      toast.error("Failed to delete product");
      console.error("Delete error:", error);
    }
  };

  if (loading) {
    return (
      <div className="p-6 space-y-6">
        <div className="flex justify-between items-center">
          <Skeleton className="h-8 w-32" />
          <div className="flex gap-2">
            <Skeleton className="h-8 w-20" />
            <Skeleton className="h-8 w-20" />
          </div>
        </div>

        <Card>
          <CardHeader>
            <Skeleton className="h-6 w-48" />
          </CardHeader>
          <CardContent className="space-y-4">
            {[...Array(6)]?.map((_, i) => (
              <div key={i} className="grid grid-cols-2 gap-4">
                <Skeleton className="h-5 w-24" />
                <Skeleton className="h-10 w-full" />
              </div>
            ))}
          </CardContent>
        </Card>

        <div className="flex gap-4">
          <Skeleton className="h-8 w-24" />
          <Skeleton className="h-8 w-24" />
        </div>
      </div>
    );
  }
  if (!product || !formState) return null;

  return (
    <div className="p-6 space-y-6">
      <div className="flex justify-between items-start">
        <div className="flex items-center gap-2">
          <Button variant="outline" size="icon" onClick={() => router.back()}>
            <ChevronLeft className="w-4 h-4" />
          </Button>
          {isEditing ? (
            <Input
              value={formState.sku}
              onChange={(e) => handleChange("sku", e.target.value)}
              className="w-full max-w-md"
            />
          ) : (
            <h1 className="text-2xl font-bold">{product.sku}</h1>
          )}
        </div>

        <div className="flex gap-2">
          {isEditing ? (
            <>
              <Button
                onClick={() => handleSave(false)}
                disabled={editSaving || approvalSaving || bomLoading}
              >
                {editSaving ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  "Save Changes"
                )}
              </Button>

              <Button variant="outline" onClick={handleCancel}>
                Cancel
              </Button>
            </>
          ) : (
            <>
              {canTransferToCommercial && (
                <Button
                  variant="default"
                  onClick={handleTransferToCommercial}
                  disabled={isTransferring}
                  className="bg-indigo-600 hover:bg-indigo-700 text-white"
                >
                  {isTransferring ? (
                    <Loader2 className="w-4 h-4 animate-spin mr-2" />
                  ) : null}
                  Transfer to Commercial
                </Button>
              )}
              {canEditOrDelete && (
                <>
                  <Button
                    variant="outline"
                    onClick={handleEditToggle}
                    disabled={dropdownsLoading}
                  >
                    Edit
                  </Button>
                  <DeleteConfirmationDialog
                    open={deleteDialogOpen}
                    onOpenChange={setDeleteDialogOpen}
                    onConfirm={handleDelete}
                    itemName={formState.sku}
                    strict={true}
                    confirmPhrase={`delete ${formState.sku} permanently`}
                  />
                </>
              )}
            </>
          )}
        </div>
      </div>

      {/* --- ERP SYNC & APPROVAL CARD --- */}
      {(() => {
        const {
          stage2Missing,
          isBarcodeMissing,
          isPackagingBomMissing,
          isReadyForSync,
        } = checkStageReadiness();

        if (product.is_product_approved) {
          const isActive = product.status?.toLowerCase() === "active";
          return (
            <Card
              className={`border ${
                isActive
                  ? "border-emerald-200 bg-emerald-50/50 dark:bg-emerald-950/20"
                  : "border-slate-200 bg-slate-50 dark:bg-slate-900/20"
              }`}
            >
              <CardContent className="p-6 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div
                    className={`p-2 rounded-full ${
                      isActive
                        ? "bg-emerald-100 dark:bg-emerald-900/50 text-emerald-600"
                        : "bg-slate-200 dark:bg-slate-800 text-slate-600"
                    }`}
                  >
                    <svg
                      className="w-5 h-5"
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M5 13l4 4L19 7"
                      />
                    </svg>
                  </div>
                  <div>
                    <h3
                      className={`font-semibold ${
                        isActive
                          ? "text-emerald-800 dark:text-emerald-300"
                          : "text-slate-800 dark:text-slate-300"
                      }`}
                    >
                      Product Approved
                    </h3>
                    <p
                      className={`text-xs ${
                        isActive
                          ? "text-emerald-600 dark:text-emerald-400"
                          : "text-slate-600 dark:text-slate-400"
                      }`}
                    >
                      {isActive
                        ? "This SKU is active and live across Tally, Vinculum, and local catalogs."
                        : "This SKU is approved but currently not live based on its status."}
                    </p>
                  </div>
                </div>
                <Badge
                  variant={isActive ? "default" : "destructive"}
                  className={isActive ? "bg-emerald-600 text-white" : ""}
                >
                  {isActive
                    ? "ACTIVE & LIVE"
                    : product.status?.toUpperCase() || "APPROVED"}
                </Badge>
              </CardContent>
            </Card>
          );
        }

        return (
          <Card className="border-slate-200 dark:border-slate-800 bg-card">
            <CardContent className="space-y-4">
              {!isReadyForSync ? (
                // LOCKED STATE (Prerequisites missing)
                <div className="p-4 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg flex items-start gap-3">
                  <span className="text-lg">🔒</span>
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                      ERP Sync Locked
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Before syncing to ERP, you must fill all core fields:{" "}
                      <span className="font-semibold text-rose-600 dark:text-rose-400">
                        {[
                          ...stage2Missing,
                          isBarcodeMissing ? "Barcode" : "",
                          isPackagingBomMissing ? "BOM Packaging Component" : "",
                        ]
                          .filter(Boolean)
                          .join(", ")}
                      </span>
                      .
                    </p>
                  </div>
                </div>
              ) : (
                // SYNC STATE (Ready)
                <div className="space-y-4">
                  <p className="text-xs text-muted-foreground">
                    Product data is complete.{" "}
                    {!isEditing &&
                      "To update sync status or approve this SKU, please click the Edit button above."}
                  </p>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {/* Vinculum Checkbox */}
                    <div className="flex items-center space-x-3 p-3 border rounded-lg bg-card">
                      <input
                        type="checkbox"
                        id="created_in_vinculum"
                        checked={
                          isEditing
                            ? formState.created_in_vinculum ?? false
                            : product.created_in_vinculum ?? false
                        }
                        disabled={
                          !isEditing ||
                          product.created_in_vinculum === true ||
                          editSaving ||
                          approvalSaving
                        }
                        onChange={(e) =>
                          handleChange("created_in_vinculum", e.target.checked)
                        }
                        className="h-5 w-5 rounded border-gray-300 text-primary cursor-pointer disabled:cursor-not-allowed"
                      />
                      <label
                        htmlFor="created_in_vinculum"
                        className="flex flex-col cursor-pointer"
                      >
                        <span className="text-sm font-semibold">
                          Registered in Vinculum
                        </span>
                        <span className="text-xs text-muted-foreground">
                          {product.created_in_vinculum
                            ? "✓ Locked & Synced"
                            : isEditing
                              ? "Pending registration (Click to update)"
                              : "Pending registration (Enter Edit Mode to update)"}
                        </span>
                      </label>
                    </div>

                    {/* Tally Checkbox */}
                    <div className="flex items-center space-x-3 p-3 border rounded-lg bg-card">
                      <input
                        type="checkbox"
                        id="created_in_tally"
                        checked={
                          isEditing
                            ? formState.created_in_tally ?? false
                            : product.created_in_tally ?? false
                        }
                        disabled={
                          !isEditing ||
                          product.created_in_tally === true ||
                          editSaving ||
                          approvalSaving
                        }
                        onChange={(e) =>
                          handleChange("created_in_tally", e.target.checked)
                        }
                        className="h-5 w-5 rounded border-gray-300 text-primary cursor-pointer disabled:cursor-not-allowed"
                      />
                      <label
                        htmlFor="created_in_tally"
                        className="flex flex-col cursor-pointer"
                      >
                        <span className="text-sm font-semibold">
                          Registered in Tally ERP
                        </span>
                        <span className="text-xs text-muted-foreground">
                          {product.created_in_tally
                            ? "✓ Locked & Synced"
                            : isEditing
                              ? "Pending registration (Click to update)"
                              : "Pending registration (Enter Edit Mode to update)"}
                        </span>
                      </label>
                    </div>
                  </div>

                  {/* Approve Button */}
                  {isEditing &&
                    formState.created_in_vinculum &&
                    formState.created_in_tally &&
                    canEditOrDelete && (
                      <div className="pt-2 border-t flex justify-end">
                        {(() => {
                          const asp = Number(formState.asp) || 0;
                          const cop = Number(formState.cop) || 0;
                          const comp_price =
                            Number(formState.competitor_price) || 0;

                          const meetsPricingCondition =
                            asp >= cop * 4 && asp <= comp_price;

                          const disableApproval =
                            !meetsPricingCondition && role !== 7;

                          return (
                            <TooltipProvider>
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <span>
                                    <Button
                                      onClick={() => handleSave(true)}
                                      disabled={
                                        editSaving ||
                                        approvalSaving ||
                                        bomLoading ||
                                        disableApproval
                                      }
                                      className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-6 py-2 rounded-lg flex items-center gap-2 transition-all duration-200 transform hover:scale-[1.02]"
                                    >
                                      {approvalSaving ? (
                                        <Loader2 className="w-4 h-4 animate-spin" />
                                      ) : (
                                        "✓ Approve Product to Live"
                                      )}
                                    </Button>
                                  </span>
                                </TooltipTrigger>
                                {disableApproval && (
                                  <TooltipContent className="bg-rose-100 text-rose-800 border-rose-200">
                                    <p className="font-semibold">
                                      Pricing Conditions Not Met
                                    </p>
                                    <p>
                                      ASP must be &gt;= COP*4 and &lt;= Competitor
                                      Price.
                                    </p>
                                    <p>Get management approval.</p>
                                  </TooltipContent>
                                )}
                              </Tooltip>
                            </TooltipProvider>
                          );
                        })()}
                      </div>
                    )}
                </div>
              )}
            </CardContent>
          </Card>
        );
      })()}

      <Card>
        <CardHeader>
          <CardTitle>Product Details</CardTitle>
        </CardHeader>

        <div className="flex flex-col lg:flex-row gap-6 px-6 pb-6">
          {/* Left Side: Product Details */}
          <div className="flex-1 space-y-4">
            {formFieldConfigs
              ?.filter((field) => {
                if (
                  ["rm_type", "rm_shape", "rm_bin"].includes(field.name) &&
                  formState.type !== "raw_material"
                ) {
                  return false;
                }
                if (
                  field.name === "barcode" &&
                  formState.requires_barcode_sku === false
                ) {
                  return false;
                }
                if (
                  [
                    "weight",
                    "height_dimension",
                    "width_dimension",
                    "length_dimension",
                  ].includes(field.name) &&
                  formState.requires_dimensions === false
                ) {
                  return false;
                }
                return true;
              })
              .map((field) => (
                <div key={field.name} className="space-y-2">
                  <Label className="font-semibold">{field.label}:</Label>
                  {isEditing ? (
                    // CHECK FOR SELECT TYPE HERE
                    field.type === "select" ? (
                      <Combobox
                        options={(field as any).options.map((opt: string) => ({
                          label: opt,
                          value: opt,
                        }))}
                        value={formState?.[field.name as keyof ProductForm] || ""}
                        onChange={(value) =>
                          handleChange(field.name as keyof ProductForm, value)
                        }
                        placeholder={`Select ${field.label}`}
                      />
                    ) : field.type === "textarea" ? (
                      <Textarea
                        value={formState?.[field.name as keyof ProductForm] ?? ""}
                        ref={(el) => {
                          if (el) {
                            el.style.height = "auto";
                            el.style.height = `${el.scrollHeight + 2}px`;
                          }
                        }}
                        onChange={(e) => {
                          e.target.style.height = "auto";
                          e.target.style.height = `${e.target.scrollHeight + 2}px`;
                          handleChange(
                            field.name as keyof ProductForm,
                            e.target.value,
                          );
                        }}
                        className="resize-none overflow-hidden"
                      />
                    ) : (
                      <Input
                        type={field.type}
                        step={field.type === "number" ? "any" : undefined}
                        value={formState?.[field.name as keyof ProductForm] ?? ""}
                        onChange={(e) =>
                          handleChange(
                            field.name as keyof ProductForm,
                            field.type === "number"
                              ? Number(e.target.value)
                              : e.target.value,
                          )
                        }
                      />
                    )
                  ) : (
                    <p className="text-muted-foreground">
                      {product?.[field.name] !== "" && product?.[field.name] !== 0
                        ? product?.[field.name]
                        : "No data found"}
                    </p>
                  )}
                </div>
              ))}
            {product?.stock_updated_at && (
              <div className="space-y-2 pt-4 mt-4 border-t">
                <Label className="font-semibold">Stock Levels Last Updated:</Label>
                <p className="text-sm text-muted-foreground">
                  {formatDistanceToNow(new Date(product.stock_updated_at), {
                    addSuffix: true,
                  })}
                </p>
              </div>
            )}
          </div>

          {/* Right Side: Dropdowns */}
          <div className="flex-1 space-y-4">
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label className="font-semibold">Product Main Type:</Label>
                {isEditing ? (
                  <Combobox
                    options={mainProductTypes.map((t: any) => ({
                      label: t.name || t.code || "Unnamed Main Type",
                      value: String(t.id),
                    }))}
                    value={
                      formState.main_product_type_id
                        ? String(formState.main_product_type_id)
                        : undefined
                    }
                    onChange={(value) =>
                      handleChange("main_product_type_id", Number(value))
                    }
                    placeholder="Select main product type"
                  />
                ) : (
                  <p className="text-muted-foreground">
                    {selectedMainProductType?.name ??
                      selectedMainProductType?.prefix_code ??
                      "N/A"}
                  </p>
                )}
              </div>
              <div className="space-y-2">
                <Label className="font-semibold">Category:</Label>
                {isEditing ? (
                  <Combobox
                    options={categories
                      .filter((cat: any) =>
                        formState.type?.toLowerCase() === "packaging"
                          ? cat.type === "packaging"
                          : cat.type === "finished_goods" || !cat.type,
                      )
                      .map((cat: any) => ({
                        label: cat.code,
                        value: String(cat.id),
                      }))}
                    value={
                      formState.category ? String(formState.category) : undefined
                    }
                    onChange={(value) => handleChange("category", Number(value))}
                    placeholder="Select category"
                  />
                ) : (
                  <p className="text-muted-foreground">
                    {selectedCategory?.code ?? "N/A"}
                  </p>
                )}
              </div>
              <div className="space-y-2">
                <Label className="font-semibold">RM Category:</Label>
                {isEditing ? (
                  <Combobox
                    options={rawMaterialCategories?.map((rm: any) => ({
                      label: rm.code,
                      value: String(rm.id),
                    }))}
                    value={
                      formState.rm_category_id
                        ? String(formState.rm_category_id)
                        : undefined
                    }
                    onChange={(value) =>
                      handleChange("rm_category_id", Number(value))
                    }
                    placeholder="Select RM Category"
                  />
                ) : (
                  <p className="text-muted-foreground">
                    {selectedRMCategory?.code ?? "N/A"}
                  </p>
                )}
              </div>

              <div className="space-y-2">
                <Label className="font-semibold">Subcategory:</Label>
                {isEditing ? (
                  <Combobox
                    options={subCategories?.map((sub: any) => ({
                      label: sub.code,
                      value: String(sub.id),
                    }))}
                    value={
                      formState.sub_category
                        ? String(formState.sub_category)
                        : undefined
                    }
                    onChange={(value) =>
                      handleChange("sub_category", Number(value))
                    }
                    placeholder="Select sub category"
                    // disabled={!formState.category || subCategories.length === 0}
                  />
                ) : (
                  <p className="text-muted-foreground">
                    {selectedSubcategory?.code ?? "N/A"}
                  </p>
                )}
              </div>

              <div className="space-y-2">
                <Label className="font-semibold">Size:</Label>
                {isEditing ? (
                  <Combobox
                    options={sizes?.map((size: any) => ({
                      label: size.name,
                      value: String(size.id),
                    }))}
                    value={formState.size ? String(formState.size) : undefined}
                    onChange={(value) => handleChange("size", Number(value))}
                    placeholder="Select size"
                  />
                ) : (
                  <p className="text-muted-foreground">
                    {selectedSize?.name ?? "N/A"}
                  </p>
                )}
              </div>

              <div className="space-y-2">
                <Label className="font-semibold">HSN:</Label>
                {isEditing ? (
                  <Combobox
                    options={hsnCodes?.map((hsn: any) => ({
                      label: `${hsn.code} - ${hsn.tax}%`,
                      value: String(hsn.id),
                    }))}
                    value={formState.hsn ? String(formState.hsn) : undefined}
                    onChange={(value) => handleChange("hsn", Number(value))}
                    placeholder="Select HSN code"
                  />
                ) : (
                  <p className="text-muted-foreground">
                    {selectedHsn
                      ? `${selectedHsn.code} - ${selectedHsn.tax}%`
                      : "N/A"}
                  </p>
                )}
              </div>

              {/* Batch Quantity Field */}
              <div className="space-y-2">
                <Label className="font-semibold">Min Batch Size (MFG):</Label>
                {isEditing ? (
                  <Input
                    type="number"
                    min="1"
                    placeholder="e.g. 7"
                    value={formState.min_batch_qty ?? ""}
                    onChange={(e) => {
                      const val =
                        e.target.value === "" ? null : Number(e.target.value);
                      handleChange("min_batch_qty", val);
                    }}
                    className="w-full"
                  />
                ) : (
                  <p className="text-muted-foreground">
                    {product?.min_batch_qty
                      ? `${product.min_batch_qty} units`
                      : "1 (Default)"}
                  </p>
                )}
                {isEditing && (
                  <p className="text-[0.7rem] text-muted-foreground italic">
                    The minimum quantity required to start a production run.
                  </p>
                )}
              </div>

              {/* Classification field */}
              <div className="space-y-2">
                <Label className="font-semibold">Classification:</Label>
                {isEditing ? (
                  <Combobox
                    options={classifications?.map((cls: any) => ({
                      label: cls.name, // or cls.code if you prefer
                      value: String(cls.id),
                    }))}
                    value={
                      formState.classification
                        ? String(formState.classification)
                        : undefined
                    }
                    onChange={(value) =>
                      handleChange("classification", Number(value))
                    }
                    placeholder="Select classification"
                  />
                ) : (
                  <p className="text-muted-foreground">
                    {selectedClassification?.name ?? "No data found"}
                  </p>
                )}
              </div>

              <div className="space-y-2">
                <Label className="font-semibold">Preferred Vendors:</Label>
                {isEditing ? (
                  <MultiSelect
                    options={allVendors?.map((vendor) => ({
                      value: String(vendor.id),
                      label: vendor.name,
                    }))}
                    selected={
                      formState.preferred_vendor_ids?.map((id: number) => {
                        const vendor = allVendors?.find((v) => v.id === id);
                        return {
                          value: String(id),
                          label: vendor ? vendor.name : "",
                        };
                      }) ?? []
                    }
                    onChange={(selected) =>
                      handleChange(
                        "preferred_vendor_ids",
                        selected?.map((s) => Number(s.value)),
                      )
                    }
                    placeholder="Select preferred vendors..."
                  />
                ) : (
                  // --- START: NEW DISPLAY LOGIC ---
                  (() => {
                    // Helper constant to keep the code clean
                    const preferredVendors = product?.preferred_vendors || [];
                    const VENDOR_DISPLAY_LIMIT = 3; // Show 3 vendors initially

                    // Split the vendors into two groups
                    const displayedVendors = preferredVendors.slice(
                      0,
                      VENDOR_DISPLAY_LIMIT,
                    );
                    const hiddenVendors =
                      preferredVendors.slice(VENDOR_DISPLAY_LIMIT);

                    if (preferredVendors.length === 0) {
                      return <p className="text-muted-foreground">N/A</p>;
                    }

                    return (
                      <div className="flex items-center gap-2 flex-wrap">
                        {/* 1. Map over and display the visible vendors as badges */}
                        {displayedVendors?.map((vendor: any) => (
                          <Badge key={vendor.id} variant="secondary">
                            {vendor.name}
                          </Badge>
                        ))}

                        {/* 2. If there are hidden vendors, show the tooltip */}
                        {hiddenVendors.length > 0 && (
                          <TooltipProvider>
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <Badge variant="outline" className="cursor-pointer">
                                  +{hiddenVendors.length} more
                                </Badge>
                              </TooltipTrigger>
                              <TooltipContent>
                                {/* List the remaining vendors inside the tooltip */}
                                {hiddenVendors?.map((vendor: any) => (
                                  <p key={vendor.id}>{vendor.name}</p>
                                ))}
                              </TooltipContent>
                            </Tooltip>
                          </TooltipProvider>
                        )}
                      </div>
                    );
                  })()
                  // --- END: NEW DISPLAY LOGIC ---
                )}
              </div>
              <div className="space-y-2">
                <Label className="font-semibold">Procurement Types:</Label>
                {isEditing ? (
                  <MultiSelect
                    options={procurementTypes?.map((type) => ({
                      value: String(type.id),
                      label: type.name,
                    }))}
                    selected={
                      formState.procurement_type_ids?.map((id: number) => {
                        const type = procurementTypes.find((t) => t.id === id);
                        return {
                          value: String(id),
                          label: type ? type.name : "",
                        };
                      }) ?? []
                    }
                    onChange={(selected) =>
                      handleChange(
                        "procurement_type_ids",
                        selected?.map((s) => Number(s.value)),
                      )
                    }
                    placeholder="Select procurement types..."
                  />
                ) : (
                  <div className="flex items-center gap-2 flex-wrap">
                    {(product?.procurement_types || []).length > 0 ? (
                      product.procurement_types?.map((type: any) => (
                        <Badge key={type.id} variant="secondary">
                          {type.name}
                        </Badge>
                      ))
                    ) : (
                      <p className="text-muted-foreground">N/A</p>
                    )}
                  </div>
                )}
              </div>
              <div className="space-y-2">
                <Label className="font-semibold">Collection:</Label>
                {isEditing ? (
                  <MultiSelectTag
                    selectedIds={selectedTags}
                    onChange={(newIds, selectedOptions) => {
                      setSelectedTags(newIds);
                      handleChange("tagIds", newIds);
                      const owners = selectedOptions
                        ?.map((opt) => opt.owner)
                        .filter(Boolean)
                        .join(", ");
                      setSelectedOwner(owners);
                      handleChange("owner", owners);
                    }}
                    placeholder="Select Collections..."
                  />
                ) : (
                  <p className="text-muted-foreground">
                    {productTags.length > 0
                      ? productTags.map((t: any) => t.name).join(", ")
                      : "No tags selected"}
                  </p>
                )}
              </div>
              <div className="space-y-2">
                <Label className="font-semibold">Owner:</Label>
                {isEditing ? (
                  <Input
                    type="text"
                    value={selectedOwner || ""}
                    readOnly
                    className="bg-muted text-muted-foreground"
                    placeholder="Owner will appear here..."
                  />
                ) : (
                  <p className="text-muted-foreground">
                    {selectedOwner ?? "No owner specified"}
                  </p>
                )}
              </div>

              {/* Status */}
              <div className="space-y-2">
                <Label className="font-semibold">Status:</Label>
                {isEditing ? (
                  <Combobox
                    options={statusOptions?.map((status: any) => ({
                      label: status.name,
                      value: String(status.id),
                    }))}
                    value={formState.status ? String(formState.status) : undefined}
                    onChange={(value) => handleChange("status", value)}
                    placeholder="Select Status"
                  />
                ) : (
                  <p className="text-muted-foreground">
                    {selectedStatus?.name ?? "N/A"}
                  </p>
                )}
              </div>

              {/* Type */}
              <div className="space-y-2">
                <Label className="font-semibold">Type:</Label>
                {isEditing ? (
                  <Combobox
                    options={typeOptions?.map((type: any) => ({
                      label: type.name,
                      value: String(type.id),
                    }))}
                    value={formState.type ? String(formState.type) : undefined}
                    onChange={(value) => handleChange("type", value)}
                    placeholder="Select type"
                  />
                ) : (
                  <p className="text-muted-foreground">
                    {selectedType?.name ?? "N/A"}
                  </p>
                )}
              </div>

              {/* Value */}
              <div className="space-y-2">
                <Label className="font-semibold">Value:</Label>
                {isEditing ? (
                  <Combobox
                    options={valueOptions?.map((v) => ({
                      label: v.name,
                      value: v.id,
                    }))}
                    value={formState.value ?? undefined}
                    onChange={(value) => handleChange("value", value)}
                    placeholder="Select Value"
                  />
                ) : (
                  <p className="text-muted-foreground">{product?.value ?? "N/A"}</p>
                )}
              </div>

              {/* Utilization */}
              <div className="space-y-2">
                <Label className="font-semibold">Utilization:</Label>
                {isEditing ? (
                  <Combobox
                    options={utilizationOptions?.map((u) => ({
                      label: u.name,
                      value: u.id,
                    }))}
                    value={formState.utilization ?? undefined}
                    onChange={(value) => handleChange("utilization", value)}
                    placeholder="Select Utilization"
                  />
                ) : (
                  <p className="text-muted-foreground">
                    {product?.utilization ?? "N/A"}
                  </p>
                )}
              </div>
              <div className="space-y-2 flex flex-col pt-2 gap-2">
                <div className="flex items-center space-x-2 p-2 border rounded-md w-full">
                  <input
                    type="checkbox"
                    id="is_bundle"
                    checked={formState.is_bundle ?? false}
                    onChange={(e) => handleChange("is_bundle", e.target.checked)}
                    className="h-4 w-4 text-primary rounded border-gray-300 focus:ring-primary cursor-pointer"
                    disabled={!isEditing}
                  />
                  <Label
                    htmlFor="is_bundle"
                    className="font-medium text-sm cursor-pointer"
                  >
                    Is Product Bundle?
                  </Label>
                  {!isEditing && (
                    <Badge
                      variant={product?.is_bundle ? "default" : "secondary"}
                      className="ml-auto"
                    >
                      {product?.is_bundle ? "BUNDLE" : "STANDARD"}
                    </Badge>
                  )}
                </div>

                {product?.type === "finished_goods" && (
                  <>
                    <div className="flex items-center space-x-2 p-2 border rounded-md w-full">
                      <input
                        type="checkbox"
                        id="requires_barcode_sku"
                        checked={formState.requires_barcode_sku ?? true}
                        onChange={(e) =>
                          handleChange("requires_barcode_sku", e.target.checked)
                        }
                        className="h-4 w-4 text-primary rounded border-gray-300 focus:ring-primary cursor-pointer"
                        disabled={!isEditing}
                      />
                      <Label
                        htmlFor="requires_barcode_sku"
                        className="font-medium text-sm cursor-pointer"
                      >
                        Requires Barcode
                      </Label>
                      {!isEditing && (
                        <Badge
                          variant={
                            product?.requires_barcode_sku !== false
                              ? "default"
                              : "secondary"
                          }
                          className="ml-auto"
                        >
                          {product?.requires_barcode_sku !== false ? "YES" : "NO"}
                        </Badge>
                      )}
                    </div>
                    <div className="flex items-center space-x-2 p-2 border rounded-md w-full">
                      <input
                        type="checkbox"
                        id="requires_dimensions"
                        checked={formState.requires_dimensions ?? true}
                        onChange={(e) =>
                          handleChange("requires_dimensions", e.target.checked)
                        }
                        className="h-4 w-4 text-primary rounded border-gray-300 focus:ring-primary cursor-pointer"
                        disabled={!isEditing}
                      />
                      <Label
                        htmlFor="requires_dimensions"
                        className="font-medium text-sm cursor-pointer"
                      >
                        Requires Dimensions
                      </Label>
                      {!isEditing && (
                        <Badge
                          variant={
                            product?.requires_dimensions !== false
                              ? "default"
                              : "secondary"
                          }
                          className="ml-auto"
                        >
                          {product?.requires_dimensions !== false ? "YES" : "NO"}
                        </Badge>
                      )}
                    </div>
                  </>
                )}
              </div>
            </CardContent>
          </div>

          <div className="w-full lg:w-[400px] space-y-4">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label className="font-semibold">Product Images:</Label>
                {isEditing && (
                  <div className="flex gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setShowImageManager(!showImageManager)}
                    >
                      <Edit className="w-4 h-4 mr-1" />
                      Manage Images
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={refreshImages}
                      disabled={isLoadingImages}
                    >
                      <RefreshCw
                        className={`w-4 h-4 ${
                          isLoadingImages ? "animate-spin" : ""
                        }`}
                      />
                    </Button>
                  </div>
                )}
              </div>

              {/* Image Management Panel - Only shown when editing */}
              {isEditing && showImageManager && (
                <Card
                  ref={imagePreviewRef} // <-- 1. Add the ref
                  tabIndex={0} // <-- 2. Make it focusable
                  onClick={handleImageAreaClick} // <-- 3. Add click handler
                  className={`relative p-4 border-dashed border-2 ${
                    isDragging ? "border-primary bg-primary/10" : "border-border"
                  } focus:outline-none focus:ring-2 focus:ring-primary`}
                  onDragEnter={handleDragEnter}
                  onDragOver={handleDragOver}
                  onDragLeave={handleDragLeave}
                  onDrop={handleDrop}
                >
                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <h4 className="font-semibold">Image Management</h4>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setShowImageManager(false)}
                      >
                        <X className="w-4 h-4" />
                      </Button>
                    </div>

                    {/* Current Image Count Info */}
                    <div className="text-sm text-muted-foreground">
                      Current images: {imageUrls.length}/5
                      {imageUrls.length < 5 &&
                        ` (${5 - imageUrls.length} remaining)`}
                    </div>

                    {/* File Upload */}
                    {/* File Upload */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <Label className="text-sm font-medium">
                          Add New Images:
                        </Label>
                        <Badge
                          variant="outline"
                          className="text-[10px] text-muted-foreground font-normal border-dashed animate-pulse"
                        >
                          Ctrl+V to Paste
                        </Badge>
                      </div>

                      {/* Standard input (mobile devices will open camera if capture is supported) */}
                      <input
                        id="image-upload"
                        type="file"
                        multiple
                        accept="image/jpeg,image/jpg,image/png,image/webp,image/heic,image/heif"
                        capture="environment"
                        onChange={(e) =>
                          handleFiles(Array.from(e.target.files || []))
                        }
                        className="block w-full text-sm text-gray-500 file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-sm file:font-semibold file:bg-primary/10 file:text-primary hover:file:bg-primary/20"
                        disabled={imageUrls.length >= 5}
                      />

                      {/* Webcam capture button for desktop */}
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setShowCamera(true)}
                        disabled={imageUrls.length >= 5}
                      >
                        <Camera className="w-4 h-4 mr-1" />
                        Take Photo
                      </Button>

                      <p className="text-xs text-muted-foreground">
                        Supported formats: JPG, JPEG, PNG, WEBP (max 5MB each)
                      </p>
                    </div>

                    {/* Image Previews for Selected Files */}
                    {selectedFiles.length > 0 && (
                      <div className="space-y-2">
                        <Label className="text-sm font-medium">
                          Selected Images:
                        </Label>
                        <div className="grid grid-cols-2 gap-2">
                          {imagePreviewUrls?.map((url, index) => (
                            <div key={index} className="relative">
                              <img
                                src={url}
                                alt={`Preview ${index + 1}`}
                                className="w-full h-24 object-cover rounded-md border"
                              />
                              <Button
                                variant="destructive"
                                size="icon"
                                className="absolute -top-2 -right-2 h-6 w-6"
                                onClick={() => removeImagePreview(index)}
                              >
                                <X className="w-3 h-3" />
                              </Button>
                            </div>
                          ))}
                        </div>
                        <div className="grid grid-cols-1 gap-2 w-full mt-3">
                          <div className="flex gap-2">
                            <Button
                              size="sm"
                              onClick={() => uploadImages("normal")}
                              disabled={isUploadingImages}
                              className="flex-1"
                            >
                              {uploadingType === "normal" ? (
                                <>
                                  <RefreshCw className="w-4 h-4 mr-1 animate-spin" />
                                  Uploading...
                                </>
                              ) : (
                                <>
                                  <Upload className="w-4 h-4 mr-1" />
                                  Upload Standard
                                </>
                              )}
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={cancelImageSelection}
                              disabled={isUploadingImages}
                              className="px-4"
                            >
                              Cancel
                            </Button>
                          </div>

                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => uploadImages("final")}
                            disabled={isUploadingImages}
                            className="w-full"
                          >
                            {uploadingType === "final" ? (
                              <>
                                <RefreshCw className="w-4 h-4 mr-1 animate-spin" />
                                Uploading...
                              </>
                            ) : (
                              <>
                                <Upload className="w-4 h-4 mr-1" />
                                Upload Final Images (Requires 2)
                              </>
                            )}
                          </Button>
                        </div>
                      </div>
                    )}

                    {/* Delete All Images */}
                    {imageUrls.length > 0 && (
                      <div className="pt-4 border-t">
                        <div className="flex items-center justify-between">
                          <div>
                            <h5 className="font-medium text-destructive">
                              Danger Zone
                            </h5>
                            <p className="text-xs text-muted-foreground">
                              This will delete all current product images from Cloud
                              Storage
                            </p>
                          </div>
                          <Button
                            variant="destructive"
                            size="sm"
                            onClick={deleteAllImages}
                            disabled={isDeletingImages}
                          >
                            {isDeletingImages ? (
                              <>
                                <RefreshCw className="w-4 h-4 mr-1 animate-spin" />
                                Deleting...
                              </>
                            ) : (
                              <>
                                <Trash2 className="w-4 h-4 mr-1" />
                                Delete All
                              </>
                            )}
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>
                  {isDragging && (
                    <div className="absolute inset-0 flex items-center justify-center bg-primary/10 rounded-md z-10">
                      <p className="font-semibold text-primary">Drop images here</p>
                    </div>
                  )}
                </Card>
              )}

              {/* Loading State */}
              {isLoadingImages && (
                <div className="flex items-center justify-center h-48 bg-muted rounded-md">
                  <div className="text-center space-y-2">
                    <RefreshCw className="w-8 h-8 text-muted-foreground mx-auto animate-spin" />
                    <p className="text-muted-foreground">Loading images...</p>
                  </div>
                </div>
              )}

              {/* Current Product Images Display */}
              {!isLoadingImages && imageUrls.length > 0 ? (
                <div className="relative w-full">
                  <Carousel>
                    <CarouselContent>
                      {imageUrls?.map((url: string, index: number) => (
                        <CarouselItem key={`${url}-${index}`} className="relative">
                          <div className="aspect-square">
                            <img
                              src={url}
                              alt={`Product image ${index + 1}`}
                              className="w-full h-full object-contain rounded-md"
                              onError={(e) => {
                                console.error(`Failed to load image: ${url}`);
                                // Show a broken image placeholder
                                e.currentTarget.src =
                                  "data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMjQiIGhlaWdodD0iMjQiIHZpZXdCb3g9IjAgMCAyNCAyNCIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj4KPHJlY3QgeD0iMyIgeT0iMyIgd2lkdGg9IjE4IiBoZWlnaHQ9IjE4IiByeD0iMiIgc3Ryb2tlPSJjdXJyZW50Q29sb3IiIHN0cm9rZS13aWR0aD0iMiIvPgo8Y2lyY2xlIGN4PSI4LjUiIGN5PSI4LjUiIHI9IjEuNSIgZmlsbD0iY3VycmVudENvbG9yIi8+CjxwYXRoIGQ9Im0yMSAxNS0zLjA4Ni0zLjA4NmEyIDIgMCAwIDAtMi44MjggMEwxNCAxMyIgc3Ryb2tlPSJjdXJyZW50Q29sb3IiIHN0cm9rZS13aWR0aD0iMiIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIiBzdHJva2UtbGluZWpvaW49InJvdW5kIi8+Cjwvc3ZnPgo=";
                              }}
                            />
                          </div>
                        </CarouselItem>
                      ))}
                    </CarouselContent>
                    {imageUrls.length > 1 && (
                      <>
                        <CarouselPrevious className="absolute top-1/2 left-2 transform -translate-y-1/2" />
                        <CarouselNext className="absolute top-1/2 right-2 transform -translate-y-1/2" />
                      </>
                    )}
                  </Carousel>
                  <div className="flex justify-center mt-2">
                    <span className="text-sm text-muted-foreground">
                      {imageUrls.length} image{imageUrls.length > 1 ? "s" : ""}{" "}
                      stored in Cloud Storage
                    </span>
                  </div>
                </div>
              ) : !isLoadingImages ? (
                <div className="flex items-center justify-center h-48 bg-muted rounded-md border-2 border-dashed">
                  <div className="text-center space-y-2">
                    <div className="flex justify-center">
                      <AlertCircle className="w-12 h-12 text-muted-foreground" />
                    </div>
                    <p className="text-muted-foreground font-medium">
                      No images available
                    </p>
                    <p className="text-sm text-muted-foreground">
                      {product?.image_url === null || product?.image_url === ""
                        ? "No images have been uploaded for this product"
                        : "Images may have been deleted or are no longer accessible"}
                    </p>
                    {isEditing && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setShowImageManager(true)}
                      >
                        <Plus className="w-4 h-4 mr-1" />
                        Add Images
                      </Button>
                    )}
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        </div>
      </Card>

      {showCamera && (
        <div className="fixed inset-0 flex items-center justify-center bg-black/70 z-50">
          <div className="bg-white p-4 rounded-lg shadow-lg space-y-4 w-[90%] max-w-md">
            <h4 className="font-semibold">Take a Photo</h4>

            {/* Webcam preview */}
            <video
              ref={videoRef}
              autoPlay
              playsInline
              className="w-full h-64 bg-black rounded-md object-cover"
            />

            <div className="flex justify-end gap-2">
              <Button variant="outline" size="sm" onClick={() => stopCamera()}>
                Cancel
              </Button>
              <Button size="sm" onClick={() => capturePhoto()}>
                Capture
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* ---------------- PRODUCT FILES SECTION ---------------- */}
      <div className="mt-6 space-y-4">
        {/* Header */}
        <div className="flex items-center justify-between">
          <Label className="text-base font-semibold">Product TechPack File</Label>
        </div>

        {/* Upload Section (only when no file) */}
        {productFiles.length === 0 && (
          <label
            htmlFor="product-file-upload"
            className="flex flex-col items-center justify-center gap-2
        border-2 border-dashed rounded-lg p-6 cursor-pointer
        hover:border-primary hover:bg-primary/5 transition"
          >
            <Upload className="w-6 h-6 text-muted-foreground" />
            <p className="text-sm font-medium">Click to upload or drag & drop</p>
            <p className="text-xs text-muted-foreground">
              PDF, DOC, DOCX, XLS, XLSX (Max 10MB)
            </p>

            <input
              id="product-file-upload"
              type="file"
              accept=".pdf,.doc,.docx,.xls,.xlsx"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleFileUpload(file);
              }}
              disabled={isUploadingFile}
            />
          </label>
        )}

        {/* Uploading State */}
        {isUploadingFile && (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <RefreshCw className="w-4 h-4 animate-spin" />
            Uploading file...
          </div>
        )}

        {/* Uploaded Files */}
        {productFiles.length > 0 && (
          <div className="space-y-2">
            {productFiles?.map((file, index) => (
              <div
                key={index}
                className="flex items-center justify-between
            rounded-lg border p-3 bg-muted/40"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <FileText className="w-5 h-5 text-primary shrink-0" />
                  <div className="min-w-0">
                    <p className="text-sm font-medium truncate">{file.filename}</p>
                    <p className="text-xs text-muted-foreground">
                      Stored in Cloud Storage
                    </p>
                  </div>
                </div>

                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => window.open(file.url, "_blank")}
                >
                  View
                </Button>
              </div>
            ))}
          </div>
        )}

        {/* Empty State */}
        {productFiles.length === 0 && !isUploadingFile && (
          <p className="text-xs text-muted-foreground text-center">
            No product files uploaded yet
          </p>
        )}
      </div>

      {/* New BOM Data Table Section */}
      <Card className="mt-6 relative">
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle>Bill of Materials</CardTitle>

            <p className="text-sm text-muted-foreground mt-1">
              {formState.is_bom_approved
                ? "Approved BOM"
                : "Draft BOM (Not Approved)"}
            </p>
          </div>

          {/* APPROVE / EXPAND BUTTONS */}
          <div className="flex items-center gap-2">
            {!isEditing &&
              productBombingData.length > 0 &&
              productBombingData.some((i) => i.has_child_bom) && (
                <Button
                  variant="outline"
                  size="sm"
                  className="text-xs h-8"
                  onClick={toggleExpandAll}
                  disabled={isExpandingAll}
                >
                  {isExpandingAll ? (
                    <>
                      <Loader2 className="h-3 w-3 mr-1 animate-spin" />
                      Expanding...
                    </>
                  ) : isAllExpanded ? (
                    "Collapse All"
                  ) : (
                    "Expand All"
                  )}
                </Button>
              )}

            <Button
              variant="outline"
              size="sm"
              className="text-xs h-8 flex items-center gap-1.5"
              onClick={() => setIsHistoryOpen(true)}
            >
              <History className="h-3.5 w-3.5 text-slate-500" />
              History
            </Button>

            <Badge variant={formState.is_bom_approved ? "default" : "secondary"}>
              {formState.is_bom_approved ? "Approved" : "Draft"}
            </Badge>

            {!isEditing && !formState.is_bom_approved && (
              <Button onClick={handleApproveBom} size="sm">
                Approve BOM
              </Button>
            )}
          </div>
        </CardHeader>

        <CardContent className="relative min-h-[120px]">
          {/* LOADER */}
          {bomLoading ? (
            <div className="absolute inset-0 flex items-center justify-center bg-white/50 dark:bg-black/40 backdrop-blur-sm z-50 rounded-xl">
              <Loader2 className="w-8 h-8 animate-spin text-primary" />
            </div>
          ) : isEditing ? (
            /* EDIT MODE */
            <BOMForm
              bomingSkus={bomingSkus}
              bombingFormState={bombingFormState}
              handleBombingFormChange={handleBombingFormChange}
              isLoadingSkus={isLoadingSkus}
              bombingMessage={bombingMessage}
              handleSave={handleSave}
              isBundle={formState.is_bundle ?? false}
              parentProductType={formState.type}
            />
          ) : productBombingData.length > 0 ? (
            /* VIEW MODE */
            <div className="rounded-md border overflow-hidden">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>SKU</TableHead>
                    <TableHead>Level</TableHead>
                    <TableHead>Unit</TableHead>
                    <TableHead>Quantity</TableHead>
                    <TableHead>Prev. Purchase Rate</TableHead>
                    <TableHead>Total Cost</TableHead>
                    <TableHead>Images</TableHead>
                  </TableRow>
                </TableHeader>

                <TableBody>
                  {renderBomRows(productBombingData, 1, "root")}
                </TableBody>
              </Table>
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center py-10">
              <p className="text-muted-foreground">No BOM found.</p>

              {!formState.is_bom_approved && (
                <p className="text-xs text-muted-foreground mt-1">
                  Create BOM and approve it.
                </p>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      <ImageBombingCarouselDialog
        open={isCarouselOpen}
        onOpenChange={setIsCarouselOpen}
        images={carouselImages}
      />

      <BOMHistoryDialog
        open={isHistoryOpen}
        onOpenChange={setIsHistoryOpen}
        productId={Number(product?.id || id)}
        parentSku={product?.sku}
      />
    </div>
  );
}

export default withAuth(ProductViewPage, [1, 2, 3, 4, 5, 7, 8, 10]);
