import { ChangeEvent, useCallback, FC, useState, useEffect, useRef } from "react";
import {
  Dialog,
  DialogTrigger,
  DialogContent,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import useStore from "@/stores/authStore";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { MultiSelect } from "@/components/ui/multi-select";
import { MultiSelectTag } from "@/components/ui/tags";
import { Combobox } from "@/components/ui/combobox";
import { Checkbox } from "@/components/ui/checkbox";
import { User } from "@/middleware/models/User";
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
} from "@/components/ui/carousel";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableHeader,
  TableRow,
  TableHead,
  TableBody,
  TableCell,
} from "@/components/ui/table";

// Removed fabrics import
import { ProductCategory } from "@/middleware/models/product-master/ProductCategory";
import { ProductSubCategory } from "@/middleware/models/product-master/ProductSubCategory";
import { ProductSize } from "@/middleware/models/product-master/ProductSize";
import { HsnCode } from "@/middleware/models/product-master/HsnCode";
import { ProductClassification } from "@/middleware/models/product-master/ProductClassification";
import { ProductTag } from "@/middleware/models/product-master/ProductTag";
import { ProcurementType } from "@/middleware/models/product-master/ProcurementType";
import { ImagePlus, Check, X, Camera } from "lucide-react";
import { FaSpinner } from "react-icons/fa";
import { ProductBombingSku } from "@/middleware/services/product-master/ProductBomingService";
import { ProductTagsService } from "@/middleware/services/product-master/ProductTagsService";

import ImageBombingCarouselDialog from "./ui/ImageBombingCarouselDialog";
import BOMForm from "./product-creation-boming";
import { toast } from "sonner";

// Define the type for the form field configuration
interface FormFieldConfig {
  name: string;
  label: string;
  type: string;
  initialValue: any;
  options?: string[];
  readOnly?: boolean;
}

interface ProductFormState {
  [key: string]: any;
  tagIds?: number[];
  owner?: string | null;
  fabricIds?: number[];
  category?: number;
  sub_category?: number;
  size?: number;
  hsn?: number;
  min_batch_qty?: number;
  classification?: number;
  is_bundle?: boolean;
  is_kid?: boolean;
}

interface BombingDataItem {
  sku: string;
  unit_of_measure: string;
  quantity: number;
  level?: number;
}

interface bombingFormState {
  selectedSkus: string[];
  quantity: string;
  unitOfMeasure: string;
  bombingData: BombingDataItem[];
}

type BombingData = {
  sku: string;
  unit_of_measure: string;
  quantity: number;
  level?: number;
};

type BombingFormState = {
  bombingData: BombingData[];
  selectedSkus: string[];
};

// Define the type for the MessageAlert component's prop
type MessageState = {
  type: "success" | "error";
  text: string;
};

const initialBombingFormState: BombingFormState = {
  bombingData: [],
  selectedSkus: [],
};

interface ProductFormDialogProps {
  open: boolean;
  setOpen: (open: boolean) => void;
  formState: ProductFormState;
  handleFormChange: (key: any, value: any) => void;
  handleImageChange: (e: ChangeEvent<HTMLInputElement>) => void;
  handleSave: () => void;
  imagePreviews: string[];

  fabrics?: any;
  setFabrics?: any;
  categories: ProductCategory[];
  rawMaterialCategories: ProductCategory[];
  subCategories: ProductSubCategory[];
  sizes: ProductSize[];
  hsnCodes: HsnCode[];
  bombingFormState: {
    selectedSkus: string[];
    quantity: string;
    unitOfMeasure: string;
    bombingData: {
      sku: string;
      unit_of_measure: string;
      quantity: number;

      image_url: string;
    }[];
  };
  bomingSkus: ProductBombingSku[];
  bombingMessage: MessageState | null;
  classification: ProductClassification[];
  isLoadingSkus: boolean;
  handleBombingFormChange: (key: string, value: any) => void;
  handleBomingSkuChange: (newData: any[]) => void;

  fields: FormFieldConfig[];
  isSubmitting: boolean;
  allVendors: User[];
  procurementTypes: ProcurementType[];
  hideTrigger?: boolean;
  mainType?: any;
  npdProjects?: { id: number; project_name: string }[];
  npdTickets?: { id: number; project_name: string }[];
}

const MessageAlert = ({ message }: { message: MessageState | null }) => {
  if (!message) return null;
  return (
    <div
      className={`p-4 rounded-lg flex items-center space-x-3 transition-all duration-300 ease-in-out transform ${
        message.type === "success"
          ? "bg-green-100 text-green-700 border border-green-200 shadow-sm"
          : "bg-red-100 text-red-700 border border-red-200 shadow-sm"
      }`}
    >
      <div className="flex-shrink-0">
        {message.type === "success" ? (
          <Check className="h-5 w-5 text-green-500" />
        ) : (
          <X className="h-5 w-5 text-red-500" />
        )}
      </div>
      <p className="text-sm font-medium">{message.text}</p>
    </div>
  );
};

const REQUIRED_FIELDS_NAMES = ["sku", "cop"];

export const ProductFormDialog: FC<ProductFormDialogProps> = ({
  open,
  setOpen,
  formState,
  handleFormChange,
  handleImageChange,
  handleSave,
  imagePreviews,
  fabrics,
  categories,
  rawMaterialCategories,
  subCategories,
  sizes,
  hsnCodes,
  classification,
  fields,
  isSubmitting,
  bombingFormState,
  handleBombingFormChange,
  handleBomingSkuChange,
  bomingSkus,

  bombingMessage,
  isLoadingSkus, // Add the isLoadingSkus prop here
  allVendors,
  procurementTypes,
  hideTrigger,
  mainType,
  npdProjects,
  npdTickets,
}) => {
  const role = useStore((state) => state.user?.role);
  const isFG = formState.type === "finished_goods";
  const hasSubCats = subCategories.some(
    (sc) => sc.category_id === Number(formState.category),
  );

  const selectedProcurementIds = formState.procurement_type_ids || [];
  const procs = procurementTypes.filter((t) =>
    selectedProcurementIds.includes(t.id),
  );
  const isProcured = procs.some((t) =>
    t.name ? t.name.toLowerCase().includes("procured") : false,
  );
  const isInHouse = procs.some((t) =>
    t.name ? ["in-house", "job-work"].includes(t.name.toLowerCase()) : false,
  );

  const [allTags, setAllTags] = useState<ProductTag[]>([]);
  const [selectedOwner, setSelectedOwner] = useState<string | null>(null);
  useEffect(() => {
    if (open) {
      const fetchAllTags = async () => {
        try {
          const response = await ProductTagsService.getProductTags();
          if (response && Array.isArray(response.tags)) {
            setAllTags(response.tags);
          } else {
            // Handle case where response.tags is not an array
            console.error("Fetched tags is not an array:", response);
            setAllTags([]);
          }
        } catch (error) {
          console.error("Failed to fetch tags for create dialog", error);
          toast.error("Could not load collections.");
          setAllTags([]);
        }
      };
      fetchAllTags();
    }
  }, [open]);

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
    { id: "LOW", name: "Low" },
    { id: "HIGH", name: "High" },
  ];
  const utilizationOptions = [
    { id: "LOW", name: "Low" },
    { id: "HIGH", name: "High" },
  ];

  const textareaFields = fields.filter((field) =>
    ["description", "remark"].includes(field.name),
  );

  const [isCarouselOpen, setIsCarouselOpen] = useState(false);
  const [carouselImages, setCarouselImages] = useState<string[]>([]);
  const [initialImageIndex, setInitialImageIndex] = useState(0);

  const [showCamera, setShowCamera] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const imagePreviewRef = useRef<HTMLDivElement>(null);
  const [showPasteMessage, setShowPasteMessage] = useState(false);

  // Use useCallback for handlePaste
  const handlePaste = useCallback(
    (event: ClipboardEvent) => {
      if (!event.clipboardData || !event.clipboardData.files) {
        return;
      }

      const files = event.clipboardData.files;
      const imageFiles = Array.from(files).filter((file) =>
        file.type.startsWith("image/"),
      );

      if (imageFiles.length > 0) {
        console.log(`Pasted ${imageFiles.length} image(s)`);
        event.preventDefault();
        handleImageChange({
          target: {
            files: imageFiles,
          },
        } as any);
        toast.success(`${imageFiles.length} image(s) pasted!`);
        setShowPasteMessage(false); // Hide the message after pasting
      }
    },
    [handleImageChange],
  );

  const handleDragOver = useCallback((event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
  }, []);

  const handleDrop = useCallback(
    (event: React.DragEvent<HTMLDivElement>) => {
      event.preventDefault();

      if (!event.dataTransfer?.files) {
        return;
      }

      const files = event.dataTransfer.files;
      const imageFiles = Array.from(files).filter((file) =>
        file.type.startsWith("image/"),
      );

      if (imageFiles.length > 0) {
        console.log(`Dropped ${imageFiles.length} image(s)`);
        handleImageChange({
          target: {
            files: imageFiles,
          },
        } as any);
        toast.success(`${imageFiles.length} image(s) dropped!`);
      }
    },
    [handleImageChange],
  );

  // Function to handle focusing on the image preview area
  const handleImageAreaClick = () => {
    setShowPasteMessage(true);
    imagePreviewRef.current?.focus();
  };

  useEffect(() => {
    const currentRef = imagePreviewRef.current;
    if (currentRef) {
      currentRef.addEventListener("paste", handlePaste);
      currentRef.addEventListener("focus", () => setShowPasteMessage(true));
      currentRef.addEventListener("blur", () => setShowPasteMessage(false));
    }

    return () => {
      if (currentRef) {
        currentRef.removeEventListener("paste", handlePaste);
        currentRef.removeEventListener("focus", () => setShowPasteMessage(true));
        currentRef.removeEventListener("blur", () => setShowPasteMessage(false));
      }
    };
  }, [handlePaste]);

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
          console.error("Webcam error:", err);
          alert("Could not access webcam. Please allow camera permission.");
          setShowCamera(false);
        });
    } else {
      stopCamera();
    }
  }, [showCamera]);

  // useEffect(() => {
  //   // This function will handle the paste event
  //   const handlePaste = (event: ClipboardEvent) => {
  //     // Check if clipboard data or files are available
  //     if (!event.clipboardData || !event.clipboardData.files) {
  //       return;
  //     }

  //     const files = event.clipboardData.files;

  //     // Filter for files that are images
  //     const imageFiles = Array.from(files).filter(file =>
  //       file.type.startsWith('image/')
  //     );

  //     // If we found any images...
  //     if (imageFiles.length > 0) {
  //       console.log(`Pasted ${imageFiles.length} image(s)`);

  //       // Stop the browser from its default paste (like pasting text)
  //       event.preventDefault();

  //       // REUSE your existing image handler!
  //       // We simulate the 'event' object it expects.
  //       handleImageChange({
  //         target: {
  //           files: imageFiles
  //         }
  //       } as any); // Use 'as any' to satisfy the ChangeEvent type

  //       toast.success(`${imageFiles.length} image(s) pasted!`);
  //     }
  //   };

  //   // Only add the listener if the dialog is open
  //   if (open) {
  //     document.addEventListener("paste", handlePaste);
  //   }

  //   // Cleanup: remove the listener when the dialog closes or component re-renders
  //   return () => {
  //     document.removeEventListener("paste", handlePaste);
  //   };

  // }, [open, handleImageChange]);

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
            // Reuse your existing handler
            handleImageChange({ target: { files: [file] } } as any);
            stopCamera();
          }
        },
        "image/jpeg",
        0.95,
      );
    }
  };

  // const handleOpenCarousel = (imageUrlsString: string) => {
  //   // 1. Split the string by the comma to get an array of URL strings.
  //   // 2. Use .map() to trim any whitespace from each URL.
  //   const urls = imageUrlsString.split(",").map((url) => url.trim());

  //   // Pass the entire array to the state.
  //   setCarouselImages(urls);
  //   setIsCarouselOpen(true);
  // };

  // const handleSkuBombingChange = (selectedValues: any) => {
  //   const options = selectedValues.map((item: any) => item.value);
  //   handleBombingFormChange("selectedSkus", options);

  //   if (options.length > 0) {
  //     const firstSelectedSku = bomingSkus.find((sku) => sku.sku === options[0]);
  //     if (firstSelectedSku) {
  //       handleBombingFormChange("unitOfMeasure", firstSelectedSku.unit_of_measure);
  //     }
  //   } else {
  //     handleBombingFormChange("unitOfMeasure", "");
  //   }
  // };

  // const handleSkuBombingChangeWithTable = (selectedItems: any) => {
  //   // The previous implementation used a flat array of SKUs.
  //   // The new approach will use an array of objects for better data handling.

  //   // Get the current selected SKUs from the multi-select
  //   const currentSelectedSkus = selectedItems.map((item: any) => item.value);

  //   // Filter out SKUs that are no longer selected
  //   // The fix: Use the logical OR operator (||) to provide a default empty array
  //   // if bombingFormState.bombingData is undefined.
  //   const newBombingData = (bombingFormState.bombingData || []).filter((item) =>
  //     currentSelectedSkus.includes(item.sku)
  //   );

  //   // Add any new SKUs that were just selected
  //   currentSelectedSkus.forEach((sku: any) => {
  //     if (!newBombingData.find((item) => item.sku === sku)) {
  //       const selectedSkuData = bomingSkus.find((item) => item.sku === sku);
  //       if (selectedSkuData) {
  //         newBombingData.push({
  //           sku: sku,
  //           unit_of_measure: selectedSkuData.unit_of_measure,

  //           quantity: 0,
  //           image_url: selectedSkuData.image_url,
  //         });
  //       }
  //     }
  //   });

  //   // Call the original handler to update the form state with the new array
  //   handleBombingFormChange("bombingData", newBombingData);
  //   handleSkuBombingChange(selectedItems); // Update the selected SKUs in the parent state
  // };

  // // New handler to update the quantity for a specific SKU in the table
  // const handleQuantityChange = (skuToUpdate: any, newQuantity: any) => {
  //   const updatedBombingData = bombingFormState.bombingData.map((item) =>
  //     item.sku === skuToUpdate ? { ...item, quantity: Number(newQuantity) } : item
  //   );
  //   handleBombingFormChange("bombingData", updatedBombingData);
  // };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {!hideTrigger && (role === 1 || role === 7 || role === 2) && (
        <DialogTrigger asChild>
          <Button>Create Product</Button>
        </DialogTrigger>
      )}
      <DialogContent className="max-w-full sm:max-w-[90vw] md:max-w-5xl p-0 h-[90vh] md:h-auto">
        <div className="border-b px-4 md:px-6 py-3 md:py-4 flex items-center justify-between">
          <DialogTitle className="text-base md:text-lg font-semibold">
            Create New Product
          </DialogTitle>
        </div>
        <div className="overflow-y-auto max-h-[calc(90vh-8rem)] md:max-h-[70vh]">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="col-span-1 md:col-span-2 px-4 md:px-6 py-4 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* NPD Project Dropdown at the very top */}
                {npdProjects && npdProjects.length > 0 && (
                  <div className="sm:col-span-2 space-y-2 pb-2 border-b border-border/40">
                    <div className="flex items-center justify-between">
                      <Label className="text-xs font-semibold text-muted-foreground">
                        NPD Project (Optional)
                      </Label>
                      {formState.npd_project_id && (
                        <button
                          type="button"
                          onClick={() =>
                            handleFormChange("npd_project_id", undefined)
                          }
                          className="text-[11px] text-destructive hover:underline font-medium"
                        >
                          Clear Selection
                        </button>
                      )}
                    </div>
                    <Combobox
                      options={npdProjects.map((p) => ({
                        value: String(p.id),
                        label: `#${p.id} - ${p.project_name}`,
                      }))}
                      value={
                        formState.npd_project_id
                          ? String(formState.npd_project_id)
                          : ""
                      }
                      onChange={(val) =>
                        handleFormChange(
                          "npd_project_id",
                          val ? Number(val) : undefined,
                        )
                      }
                      placeholder="Select NPD Project (ID & Name)"
                      widthClass="w-full"
                    />
                  </div>
                )}

                {/* NPD Ticket Dropdown at the top */}
                {npdTickets && npdTickets.length > 0 && (
                  <div className="sm:col-span-2 space-y-2 pb-2 border-b border-border/40">
                    <div className="flex items-center justify-between">
                      <Label className="text-xs font-semibold text-muted-foreground">
                        NPD Ticket (Optional)
                      </Label>
                      {formState.npd_ticket_id && (
                        <button
                          type="button"
                          onClick={() =>
                            handleFormChange("npd_ticket_id", undefined)
                          }
                          className="text-[11px] text-destructive hover:underline font-medium"
                        >
                          Clear Selection
                        </button>
                      )}
                    </div>
                    <Combobox
                      options={(npdTickets || [])
                        .filter(
                          (t: any) =>
                            t.status !== "Pending Approval" &&
                            t.status !== "Rejected"
                        )
                        .map((t) => ({
                          value: String(t.id),
                          label: `#${t.id} - ${t.project_name}`,
                        }))}
                      value={
                        formState.npd_ticket_id
                          ? String(formState.npd_ticket_id)
                          : ""
                      }
                      onChange={(val) =>
                        handleFormChange(
                          "npd_ticket_id",
                          val ? Number(val) : undefined,
                        )
                      }
                      placeholder="Select NPD Ticket (ID & Name)"
                      widthClass="w-full"
                    />
                  </div>
                )}

                {isFG ? (
                  /* ── FINISHED GOODS OPTIMIZED LAYOUT ── */
                  <>
                    {/* 1. Product Type */}
                    <div className="space-y-2">
                      <Label className="required">Type</Label>
                      <Combobox
                        options={typeOptions.map((t) => ({
                          value: t.id,
                          label: t.name,
                        }))}
                        value={formState.type || ""}
                        onChange={(val) => handleFormChange("type", val)}
                        placeholder="Select Type"
                        widthClass="w-full"
                      />
                    </div>

                    {/* 2. Category */}
                    <div className="space-y-2">
                      <Label className="required">Category</Label>
                      <Combobox
                        options={categories
                          .filter(
                            (c: any) => c.type === "finished_goods" || !c.type,
                          )
                          .map((c: any) => ({
                            value: String(c.id),
                            label: c.code,
                          }))}
                        value={String(formState.category ?? "")}
                        onChange={(value) => handleFormChange("category", value)}
                        placeholder="Select Category"
                        widthClass="w-full"
                      />
                    </div>

                    {/* 3. Sub Category */}
                    {hasSubCats && (
                      <div className="space-y-2">
                        <Label>Sub Category</Label>
                        <Combobox
                          options={subCategories
                            .filter(
                              (sc) => sc.category_id === Number(formState.category),
                            )
                            .map((sc: any) => ({
                              value: String(sc.id),
                              label: sc.name,
                            }))}
                          value={String(formState.sub_category ?? "")}
                          onChange={(value) =>
                            handleFormChange("sub_category", value)
                          }
                          placeholder="Select Sub Category"
                          widthClass="w-full"
                        />
                      </div>
                    )}

                    {/* 4. Kid Product & 5. Size */}
                    <div className="flex flex-col space-y-4 pt-4">
                      <div className="flex items-center space-x-2">
                        <Checkbox
                          id="is_kid"
                          checked={!!formState.is_kid}
                          onCheckedChange={(checked) =>
                            handleFormChange("is_kid", !!checked)
                          }
                        />
                        <Label htmlFor="is_kid" className="cursor-pointer">
                          Kid Product
                        </Label>
                      </div>

                      {mainType?.is_finished_good_need_approval && (
                        <>
                          <div className="flex items-center space-x-2">
                            <Checkbox
                              id="requires_barcode_sku"
                              checked={
                                formState.requires_barcode_sku ??
                                mainType?.requires_barcode !== false
                              }
                              onCheckedChange={(checked) =>
                                handleFormChange("requires_barcode_sku", !!checked)
                              }
                            />
                            <Label
                              htmlFor="requires_barcode_sku"
                              className="cursor-pointer"
                            >
                              Requires Barcode
                            </Label>
                          </div>
                          <div className="flex items-center space-x-2">
                            <Checkbox
                              id="requires_dimensions"
                              checked={formState.requires_dimensions ?? true}
                              onCheckedChange={(checked) =>
                                handleFormChange("requires_dimensions", !!checked)
                              }
                            />
                            <Label
                              htmlFor="requires_dimensions"
                              className="cursor-pointer"
                            >
                              Requires Dimensions
                            </Label>
                          </div>
                        </>
                      )}
                    </div>
                    <div className="space-y-2">
                      <Label>Size</Label>
                      <Combobox
                        options={sizes.map((s: any) => ({
                          value: String(s.id),
                          label: s.name,
                        }))}
                        value={String(formState.size ?? "")}
                        onChange={(value) => handleFormChange("size", value)}
                        placeholder="Select Size"
                        widthClass="w-full"
                      />
                    </div>

                    {/* 6. SKU */}
                    <div className="space-y-2">
                      <Label className="required">SKU</Label>
                      <Input
                        value={formState.sku ?? ""}
                        readOnly
                        className="bg-muted font-mono"
                        placeholder="Auto-generated"
                      />
                    </div>

                    {/* 7. UOM & 8. Color */}
                    <div className="space-y-2">
                      <Label className="required">Unit of Measure</Label>
                      <Combobox
                        options={[
                          { value: "Grms", label: "Grms" },
                          { value: "kg", label: "kg" },
                          { value: "Mtr", label: "Mtr" },
                          { value: "Nos", label: "Nos" },
                          { value: "PCS", label: "PCS" },
                          { value: "Set", label: "Set" },
                        ]}
                        value={formState.unit_of_measure ?? ""}
                        onChange={(value) =>
                          handleFormChange("unit_of_measure", value)
                        }
                        placeholder="Select UOM"
                        widthClass="w-full"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label>Color</Label>
                      <Input
                        value={formState.color ?? ""}
                        onChange={(e) => handleFormChange("color", e.target.value)}
                        placeholder="e.g. Red"
                      />
                    </div>

                    {/* 9. Remark */}
                    <div className="space-y-2 sm:col-span-2">
                      <Label className="required">Remark</Label>
                      <Textarea
                        value={formState.remark ?? ""}
                        onChange={(e) => handleFormChange("remark", e.target.value)}
                        placeholder="Internal remarks..."
                        className="min-h-[80px]"
                      />
                    </div>

                    {/* Procurement & BOM */}
                    <div className="sm:col-span-2 border-t pt-4 mt-2">
                      <Label className="text-base font-semibold mb-4 block">
                        Procurement & Production
                      </Label>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="space-y-2">
                          <Label className="required">Procurement Types</Label>
                          <MultiSelect
                            options={(procurementTypes ?? []).map((type) => ({
                              value: String(type.id),
                              label: type.name || "",
                            }))}
                            selected={
                              formState.procurement_type_ids?.map((id: number) => {
                                const type = procurementTypes.find(
                                  (t) => t.id === id,
                                );
                                return {
                                  value: String(id),
                                  label: type?.name || "",
                                };
                              }) ?? []
                            }
                            onChange={(selected) =>
                              handleFormChange(
                                "procurement_type_ids",
                                selected.map((s) => Number(s.value)),
                              )
                            }
                            placeholder="Select procurement types..."
                          />
                        </div>

                        {isProcured && (
                          <div className="space-y-2">
                            <Label>Preferred Vendors</Label>
                            <MultiSelect
                              options={(allVendors ?? []).map((v) => ({
                                value: String(v.id),
                                label: v.name || "Unknown",
                              }))}
                              selected={
                                formState.preferred_vendor_ids?.map(
                                  (id: number) => {
                                    const v = allVendors.find((t) => t.id === id);
                                    return {
                                      value: String(id),
                                      label: v?.name || "",
                                    };
                                  },
                                ) ?? []
                              }
                              onChange={(selected) =>
                                handleFormChange(
                                  "preferred_vendor_ids",
                                  selected.map((s) => Number(s.value)),
                                )
                              }
                              placeholder="Select vendors..."
                            />
                          </div>
                        )}

                        {isProcured && (
                          <>
                            <div className="space-y-2">
                              <Label>Vendor Lead Time (Days)</Label>
                              <Input
                                type="number"
                                step="any"
                                value={formState.vendor_lead_time ?? ""}
                                onChange={(e) =>
                                  handleFormChange(
                                    "vendor_lead_time",
                                    e.target.value === ""
                                      ? null
                                      : Number(e.target.value),
                                  )
                                }
                              />
                            </div>
                            <div className="space-y-2">
                              <Label>MOQ</Label>
                              <Input
                                type="number"
                                value={formState.moq ?? ""}
                                onChange={(e) =>
                                  handleFormChange("moq", e.target.value)
                                }
                              />
                            </div>
                          </>
                        )}

                        {isInHouse && (
                          <div className="space-y-2">
                            <Label>Min Batch Size (MFG)</Label>
                            <Input
                              type="number"
                              min="1"
                              value={formState.min_batch_qty ?? ""}
                              onChange={(e) =>
                                handleFormChange("min_batch_qty", e.target.value)
                              }
                            />
                          </div>
                        )}
                      </div>
                    </div>

                    {isInHouse && (
                      <div className="sm:col-span-2 border-t pt-4">
                        <Label className="text-base font-semibold mb-2 block">
                          Bill of Materials (BOM)
                        </Label>
                        <BOMForm
                          bombingFormState={bombingFormState}
                          handleBombingFormChange={handleBombingFormChange}
                          bomingSkus={bomingSkus}
                          isLoadingSkus={isLoadingSkus}
                          bombingMessage={bombingMessage || undefined}
                          isBundle={formState.is_bundle ?? false}
                        />
                      </div>
                    )}

                    {/* Pricing & Dimensions */}
                    <div className="sm:col-span-2 border-t pt-4 mt-2">
                      <Label className="text-base font-semibold mb-4 block">
                        Pricing & Dimensions
                      </Label>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="space-y-2">
                          <Label className="required">COP</Label>
                          <Input
                            type="number"
                            value={formState.cop ?? ""}
                            onChange={(e) =>
                              handleFormChange("cop", e.target.value)
                            }
                          />
                        </div>
                        <div className="space-y-2">
                          <Label className="required">Calculated MRP</Label>
                          <Input
                            type="number"
                            value={formState.calculated_mrp ?? ""}
                            onChange={(e) =>
                              handleFormChange("calculated_mrp", e.target.value)
                            }
                          />
                        </div>
                        <div className="space-y-2">
                          <Label>Landing Price</Label>
                          <Input
                            type="number"
                            value={formState.landing_price ?? ""}
                            readOnly
                            className="bg-muted"
                          />
                        </div>
                        <div className="space-y-2">
                          <Label>COGS</Label>
                          <Input
                            type="number"
                            value={formState.cogs ?? ""}
                            onChange={(e) =>
                              handleFormChange("cogs", e.target.value)
                            }
                          />
                        </div>
                        <div className="space-y-2">
                          <Label>Competitor Price</Label>
                          <Input
                            type="number"
                            value={formState.competitor_price ?? ""}
                            onChange={(e) =>
                              handleFormChange("competitor_price", e.target.value)
                            }
                          />
                        </div>
                        <div className="space-y-2">
                          <Label>Min Launch Qty</Label>
                          <Input
                            type="number"
                            value={formState.min_launch_qty ?? ""}
                            onChange={(e) =>
                              handleFormChange("min_launch_qty", e.target.value)
                            }
                          />
                        </div>
                      </div>
                    </div>

                    {formState.requires_dimensions !== false && (
                      <div className="sm:col-span-2 grid grid-cols-2 sm:grid-cols-4 gap-4 mt-2">
                        <div className="space-y-2">
                          <Label>Weight (Grms)</Label>
                          <Input
                            type="number"
                            value={formState.weight ?? ""}
                            onChange={(e) =>
                              handleFormChange("weight", e.target.value)
                            }
                          />
                        </div>
                        <div className="space-y-2">
                          <Label>Height (cm)</Label>
                          <Input
                            type="number"
                            value={formState.height_dimension ?? ""}
                            onChange={(e) =>
                              handleFormChange("height_dimension", e.target.value)
                            }
                          />
                        </div>
                        <div className="space-y-2">
                          <Label>Width (cm)</Label>
                          <Input
                            type="number"
                            value={formState.width_dimension ?? ""}
                            onChange={(e) =>
                              handleFormChange("width_dimension", e.target.value)
                            }
                          />
                        </div>
                        <div className="space-y-2">
                          <Label>Length (cm)</Label>
                          <Input
                            type="number"
                            value={formState.length_dimension ?? ""}
                            onChange={(e) =>
                              handleFormChange("length_dimension", e.target.value)
                            }
                          />
                        </div>
                      </div>
                    )}
                  </>
                ) : (
                  /* ── GENERIC DYNAMIC LAYOUT (Other Types) ── */
                  <>
                    <div className="space-y-2">
                      <Label className="required">Type</Label>
                      <Combobox
                        options={typeOptions.map((t) => ({
                          value: t.id,
                          label: t.name,
                        }))}
                        value={formState.type || ""}
                        onChange={(val) => handleFormChange("type", val)}
                        placeholder="Select Type"
                        widthClass="w-full"
                      />
                    </div>
                    {categories &&
                      categories.length > 0 &&
                      formState.type !== "raw_material" && (
                        <div className="space-y-2">
                          <Label htmlFor="category" className="required">
                            Category
                          </Label>
                          <Combobox
                            options={categories
                              .filter((c: any) =>
                                formState.type === "packaging"
                                  ? c.type === "packaging"
                                  : c.type === "finished_goods" || !c.type,
                              )
                              .map((c: any) => ({
                                value: String(c.id),
                                label: c.code,
                              }))}
                            value={String(formState.category ?? "")}
                            onChange={(value) =>
                              handleFormChange("category", value)
                            }
                            placeholder="Select Category"
                            widthClass="w-full"
                          />
                        </div>
                      )}
                    {formState.type === "raw_material" &&
                      rawMaterialCategories &&
                      rawMaterialCategories.length > 0 && (
                        <div className="space-y-2">
                          <Label htmlFor="rm_category_id" className="required">
                            RM Category
                          </Label>
                          <Combobox
                            options={rawMaterialCategories.map((c: any) => ({
                              value: String(c.id),
                              label: c.name || c.code || "Unnamed Category",
                            }))}
                            value={
                              formState.rm_category_id
                                ? String(formState.rm_category_id)
                                : ""
                            }
                            onChange={(value) =>
                              handleFormChange(
                                "rm_category_id",
                                value ? Number(value) : null,
                              )
                            }
                            placeholder="Select RM Category"
                            widthClass="w-full"
                          />
                        </div>
                      )}
                    {fields
                      .filter(
                        (f) =>
                          (f.name !== "barcode" ||
                            formState.requires_barcode_sku !== false) &&
                          // Hide raw costing fields from generic loop for packaging so we display structured card
                          (formState.type !== "packaging" ||
                            ![
                              "cop",
                              "landing_price",
                              "purchase_unit_rate",
                              "purchase_gst_pct",
                              "shipping_unit_rate",
                              "shipping_gst_pct",
                              "labor_unit_rate",
                              "labor_gst_pct",
                            ].includes(f.name)) &&
                          // Also don't show breakdown fields in non-packaging unless type is packaging
                          (formState.type === "packaging" ||
                            ![
                              "purchase_unit_rate",
                              "purchase_gst_pct",
                              "shipping_unit_rate",
                              "shipping_gst_pct",
                              "labor_unit_rate",
                              "labor_gst_pct",
                            ].includes(f.name)),
                      )
                      .map((fieldConfig) => (
                        <div className="space-y-2" key={fieldConfig.name}>
                          <Label
                            htmlFor={fieldConfig.name}
                            className={
                              REQUIRED_FIELDS_NAMES.includes(fieldConfig.name)
                                ? "required"
                                : ""
                            }
                          >
                            {fieldConfig.label}
                          </Label>
                          {fieldConfig.type === "select" ? (
                            <Combobox
                              options={(fieldConfig as any).options.map(
                                (opt: string) => ({ value: opt, label: opt }),
                              )}
                              value={formState[fieldConfig.name] ?? ""}
                              onChange={(value) =>
                                handleFormChange(fieldConfig.name, value)
                              }
                              placeholder={`Select ${fieldConfig.label}`}
                              widthClass="w-full"
                            />
                          ) : (
                            <Input
                              id={fieldConfig.name}
                              type={
                                fieldConfig.type === "number" ? "number" : "text"
                              }
                              value={formState[fieldConfig.name] ?? ""}
                              placeholder={
                                fieldConfig.name === "sku" ? "Auto-generated" : ""
                              }
                              readOnly={
                                fieldConfig.readOnly ||
                                (fieldConfig.name === "sku" &&
                                  formState.type === "packaging")
                              }
                              className={
                                fieldConfig.readOnly ||
                                (fieldConfig.name === "sku" &&
                                  formState.type === "packaging")
                                  ? "bg-muted font-mono"
                                  : fieldConfig.name === "sku"
                                    ? "font-mono"
                                    : ""
                              }
                              onChange={(e) => {
                                let v = e.target.value;
                                if (fieldConfig.name === "sku") v = v.toUpperCase();
                                handleFormChange(fieldConfig.name, v);
                              }}
                            />
                          )}
                        </div>
                      ))}

                    {/* Packaging Costing (COP) Breakdown Section */}
                    {formState.type === "packaging" && (
                      <div className="sm:col-span-2 space-y-3.5 bg-slate-50/80 dark:bg-slate-800/40 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
                        <div>
                          <Label className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                            Packaging Cost of Production (COP) Breakdown
                          </Label>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            Unit rate is mandatory. Shipping and labour charges are optional.
                          </p>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {/* 1. Unit Rate & GST */}
                          <div className="space-y-1">
                            <Label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                              Unit Rate <span className="text-rose-500">*</span>
                            </Label>
                            <Input
                              type="number"
                              step="any"
                              placeholder="e.g. 15.00"
                              value={formState.purchase_unit_rate ?? ""}
                              onChange={(e) =>
                                handleFormChange("purchase_unit_rate", e.target.value)
                              }
                              className="h-9"
                            />
                          </div>
                          <div className="space-y-1">
                            <Label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                              Unit Rate GST %
                            </Label>
                            <Select
                              value={String(formState.purchase_gst_pct ?? 18)}
                              onValueChange={(v) =>
                                handleFormChange("purchase_gst_pct", Number(v))
                              }
                            >
                              <SelectTrigger className="h-9">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                {[0, 5, 12, 18, 28].map((g) => (
                                  <SelectItem key={g} value={String(g)}>
                                    {g}% GST
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>

                          {/* 2. Shipping Charges & GST */}
                          <div className="space-y-1">
                            <Label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                              Shipping / Courier Charges (Per Unit)
                            </Label>
                            <Input
                              type="number"
                              step="any"
                              placeholder="0 (Optional)"
                              value={formState.shipping_unit_rate ?? ""}
                              onChange={(e) =>
                                handleFormChange("shipping_unit_rate", e.target.value)
                              }
                              className="h-9"
                            />
                          </div>
                          <div className="space-y-1">
                            <Label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                              Shipping GST %
                            </Label>
                            <Select
                              value={String(formState.shipping_gst_pct ?? 18)}
                              onValueChange={(v) =>
                                handleFormChange("shipping_gst_pct", Number(v))
                              }
                            >
                              <SelectTrigger className="h-9">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                {[0, 5, 12, 18, 28].map((g) => (
                                  <SelectItem key={g} value={String(g)}>
                                    {g}% GST
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>

                          {/* 3. Labor Charges & GST */}
                          <div className="space-y-1">
                            <Label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                              Labor Charges (Per Unit)
                            </Label>
                            <Input
                              type="number"
                              step="any"
                              placeholder="0 (Optional)"
                              value={formState.labor_unit_rate ?? ""}
                              onChange={(e) =>
                                handleFormChange("labor_unit_rate", e.target.value)
                              }
                              className="h-9"
                            />
                          </div>
                          <div className="space-y-1">
                            <Label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                              Labor GST %
                            </Label>
                            <Select
                              value={String(formState.labor_gst_pct ?? 18)}
                              onValueChange={(v) =>
                                handleFormChange("labor_gst_pct", Number(v))
                              }
                            >
                              <SelectTrigger className="h-9">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                {[0, 5, 12, 18, 28].map((g) => (
                                  <SelectItem key={g} value={String(g)}>
                                    {g}% GST
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                        </div>

                        {/* 4. Live Calculated COP & Landing Price Badges */}
                        <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-200/80 dark:border-slate-700/80">
                          <div className="bg-white dark:bg-slate-900 p-2.5 rounded-lg border border-slate-200 dark:border-slate-700">
                            <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 block uppercase">
                              Calculated COP (Cost)
                            </span>
                            <span className="text-base font-bold text-slate-900 dark:text-slate-100">
                              ₹{Number(formState.cop || 0).toFixed(2)}
                            </span>
                          </div>
                          <div className="bg-emerald-50 dark:bg-emerald-950/30 p-2.5 rounded-lg border border-emerald-200 dark:border-emerald-800/50">
                            <span className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-400 block uppercase">
                              Landing Price (Incl. GST)
                            </span>
                            <span className="text-base font-bold text-emerald-700 dark:text-emerald-300">
                              ₹{Number(formState.landing_price || 0).toFixed(2)}
                            </span>
                          </div>
                        </div>
                      </div>
                    )}
                    <div className="space-y-2 sm:col-span-2">
                      <Label>Remark</Label>
                      <Textarea
                        value={formState.remark ?? ""}
                        onChange={(e) => handleFormChange("remark", e.target.value)}
                        placeholder="Internal remarks..."
                      />
                    </div>
                  </>
                )}
              </div>
            </div>
            <div className="col-span-1 px-4 md:px-6 py-4 md:border-l space-y-4">
              <div className="space-y-4">
                {imagePreviews.length > 0 ? (
                  <div
                    className="relative w-full"
                    ref={imagePreviewRef}
                    onDrop={handleDrop}
                    onDragOver={handleDragOver}
                    onClick={handleImageAreaClick}
                    tabIndex={0}
                  >
                    <Carousel>
                      <CarouselContent>
                        {imagePreviews.map((preview, index) => (
                          <CarouselItem key={index}>
                            <div className="h-40 rounded-xl flex items-center justify-center">
                              <img
                                src={preview}
                                alt={`Preview ${index + 1}`}
                                className="object-contain h-full w-full rounded-xl"
                              />
                            </div>
                          </CarouselItem>
                        ))}
                      </CarouselContent>
                      {imagePreviews.length > 1 && (
                        <>
                          <CarouselPrevious className="absolute top-1/2 left-0 transform -translate-y-1/2" />
                          <CarouselNext className="absolute top-1/2 right-0 transform -translate-y-1/2" />
                        </>
                      )}
                    </Carousel>
                    {showPasteMessage && (
                      <div className="absolute inset-0 flex items-center justify-center bg-black/50 text-white rounded-xl">
                        Paste image here
                      </div>
                    )}
                  </div>
                ) : (
                  <div
                    className="flex items-center justify-center h-48 bg-muted rounded-md relative"
                    ref={imagePreviewRef}
                    onDrop={handleDrop}
                    onDragOver={handleDragOver}
                    onClick={handleImageAreaClick}
                    tabIndex={0} // Make the div focusable
                  >
                    <p className="text-muted-foreground">No images available</p>
                    {showPasteMessage && (
                      <div className="absolute inset-0 flex items-center justify-center bg-black/50 text-white rounded-md">
                        Paste image here
                      </div>
                    )}
                  </div>
                )}
                <div className="pt-2">
                  <input
                    type="file"
                    id="imageInput"
                    capture="environment"
                    multiple
                    accept="image/*"
                    onChange={handleImageChange}
                    className="hidden"
                  />
                  <label
                    htmlFor="imageInput"
                    className="w-full inline-flex items-center justify-center gap-2 rounded-md bg-primary text-primary-foreground hover:bg-primary/90 h-10 px-4 py-2 cursor-pointer"
                  >
                    <ImagePlus size={16} />
                    <span>Upload Images</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowCamera(true)}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-md border border-gray-700 hover:bg-gray-700 h-10 px-4 py-2"
                  >
                    <Camera size={16} />
                    <span>Take Photo</span>
                  </button>
                </div>

                <div className="border-t pt-4 space-y-4">
                  <Label className="text-base font-semibold block">
                    Inventory & Meta
                  </Label>

                  {isProcured && !isFG && (
                    <div className="space-y-2">
                      <Label>Preferred Vendors</Label>
                      <MultiSelect
                        options={allVendors.map((vendor) => ({
                          value: String(vendor.id),
                          label: vendor.name || "",
                        }))}
                        selected={
                          formState.preferred_vendor_ids?.map((id: number) => {
                            const vendor = allVendors.find((v) => v.id === id);
                            return {
                              value: String(id),
                              label: vendor?.name || "",
                            };
                          }) ?? []
                        }
                        onChange={(selected) =>
                          handleFormChange(
                            "preferred_vendor_ids",
                            selected.map((s) => Number(s.value)),
                          )
                        }
                        placeholder="Select preferred vendors..."
                      />
                    </div>
                  )}

                  {!isFG && (
                    <div className="space-y-2">
                      <Label>Procurement Types</Label>
                      <MultiSelect
                        options={(procurementTypes ?? []).map((type) => ({
                          value: String(type.id),
                          label: type.name || "",
                        }))}
                        selected={
                          formState.procurement_type_ids?.map((id: number) => {
                            const type = procurementTypes.find((t) => t.id === id);
                            return {
                              value: String(id),
                              label: type?.name || "",
                            };
                          }) ?? []
                        }
                        onChange={(selected) =>
                          handleFormChange(
                            "procurement_type_ids",
                            selected.map((s) => Number(s.value)),
                          )
                        }
                        placeholder="Select procurement types..."
                      />
                    </div>
                  )}

                  {!isFG && (
                    <div className="space-y-2">
                      <Label className="font-semibold flex items-center gap-1">
                        Min Batch Size (MFG)
                        <span className="text-[0.7rem] text-muted-foreground font-normal">
                          (Default: 1)
                        </span>
                      </Label>
                      <Input
                        type="number"
                        min="1"
                        placeholder="e.g. 7"
                        value={formState.min_batch_qty || ""}
                        onChange={(e) => {
                          const val =
                            e.target.value === "" ? 1 : Number(e.target.value);
                          handleFormChange("min_batch_qty", val);
                        }}
                        className="w-full"
                      />
                    </div>
                  )}

                  {!isFG && (
                    <div className="space-y-4 pb-4 border-b">
                      {[
                        {
                          label: "RM Category",
                          name: "rm_category_id",
                          options: rawMaterialCategories,
                          visible: false, // Moved to main form
                        },
                        {
                          label: "Sub Category",
                          name: "sub_category",
                          options: subCategories,
                          visible: true,
                        },
                        {
                          label: "Size",
                          name: "size",
                          options: sizes,
                          visible: true,
                        },
                        {
                          label: "HSN",
                          name: "hsn",
                          options: hsnCodes.map((h) => ({
                            id: h.id,
                            name: `${h.code} - ${h.tax}%`,
                          })),
                          visible: true,
                        },
                      ].map(({ label, name, options, visible }) => {
                        if (!visible) return null;
                        return (
                          <div className="space-y-2" key={name}>
                            <Label>{label}</Label>
                            <Combobox
                              options={(options || []).map((opt) => ({
                                value: String(opt.id),
                                label:
                                  (opt as any).name ??
                                  (opt as any).code ??
                                  "Unnamed",
                              }))}
                              value={formState[name] ? String(formState[name]) : ""}
                              onChange={(value) => handleFormChange(name, value)}
                              placeholder={`Select ${label}`}
                              widthClass="w-full"
                            />
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <div className="space-y-2">
                    <Label>Classification</Label>
                    <Combobox
                      options={(classification || []).map((opt) => ({
                        value: String(opt.id),
                        label: opt.name || "Unnamed",
                      }))}
                      value={String(formState.classification ?? "")}
                      onChange={(value) =>
                        handleFormChange("classification", value)
                      }
                      placeholder="Select Classification"
                      widthClass="w-full"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label>Status</Label>
                      <Combobox
                        options={statusOptions.map((opt) => ({
                          value: opt.id,
                          label: opt.name,
                        }))}
                        value={formState.status ?? ""}
                        onChange={(value) => handleFormChange("status", value)}
                        placeholder="Status"
                        widthClass="w-full"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label>Value</Label>
                      <Combobox
                        options={valueOptions.map((opt) => ({
                          value: opt.id,
                          label: opt.name,
                        }))}
                        value={formState.value ?? ""}
                        onChange={(value) => handleFormChange("value", value)}
                        placeholder="Value"
                        widthClass="w-full"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label>Utilization</Label>
                      <Combobox
                        options={utilizationOptions.map((opt) => ({
                          value: opt.id,
                          label: opt.name,
                        }))}
                        value={formState.utilization ?? ""}
                        onChange={(value) => handleFormChange("utilization", value)}
                        placeholder="Utilization"
                        widthClass="w-full"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label>Min Stock</Label>
                      <Input
                        type="number"
                        value={formState.min_stock ?? ""}
                        onChange={(e) =>
                          handleFormChange("min_stock", e.target.value)
                        }
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label>Max Stock</Label>
                      <Input
                        type="number"
                        value={formState.max_stock ?? ""}
                        onChange={(e) =>
                          handleFormChange("max_stock", e.target.value)
                        }
                      />
                    </div>
                    <div className="space-y-2">
                      <Label>Available Stock</Label>
                      <Input
                        type="number"
                        value={formState.available_stock ?? ""}
                        readOnly
                        className="bg-muted"
                      />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Label>Collection</Label>
                    <MultiSelectTag
                      selectedIds={formState.tagIds ?? []}
                      onChange={(selectedIds, selectedOptions) => {
                        handleFormChange("tagIds", selectedIds);
                        const owners = selectedOptions
                          .map((opt) => opt.owner)
                          .filter(Boolean)
                          .join(", ");
                        setSelectedOwner(owners);
                        handleFormChange("owner", owners);
                      }}
                      placeholder="Select tags..."
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Owner</Label>
                    <Input
                      type="text"
                      value={selectedOwner || ""}
                      readOnly
                      className="bg-muted text-muted-foreground"
                      placeholder="Owner will appear here..."
                    />
                  </div>
                  {/* Fabrics field removed */}
                  <div className="flex items-center space-x-2 p-2 border rounded-md h-10 w-full">
                    <Checkbox
                      id="is_bundle"
                      checked={!!formState.is_bundle}
                      onCheckedChange={(checked) =>
                        handleFormChange("is_bundle", !!checked)
                      }
                    />
                    <Label htmlFor="is_bundle" className="cursor-pointer">
                      Is Bundle?
                    </Label>
                  </div>
                </div>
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
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => stopCamera()}
                        >
                          Cancel
                        </Button>
                        <Button size="sm" onClick={() => capturePhoto()}>
                          Capture
                        </Button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {!isFG && (isInHouse || formState.is_bundle) && (
            <BOMForm
              bomingSkus={bomingSkus}
              bombingFormState={bombingFormState}
              handleBombingFormChange={handleBombingFormChange}
              isLoadingSkus={isLoadingSkus}
              bombingMessage={bombingMessage || undefined}
              isBundle={formState.is_bundle ?? false}
            />
          )}
        </div>

        <ImageBombingCarouselDialog
          open={isCarouselOpen}
          onOpenChange={setIsCarouselOpen}
          images={carouselImages}
        />

        <DialogFooter className="px-4 md:px-6 py-3 md:py-4 border-t">
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={isSubmitting}>
            {isSubmitting ? (
              <>
                <FaSpinner className="animate-spin mr-2" />
                Creating ...
              </>
            ) : (
              "Create"
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
