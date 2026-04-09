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
import { User } from "@/middleware/models/User";
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
} from "@/components/ui/carousel";
import {
  Table,
  TableHeader,
  TableRow,
  TableHead,
  TableBody,
  TableCell,
} from "@/components/ui/table";

import { ProductFabric } from "@/middleware/models/product-master/ProductFabric";
import { ProductCategory } from "@/middleware/models/product-master/ProductCategory";
import { ProductSubCategory } from "@/middleware/models/product-master/ProductSubCategory";
import { ProductSize } from "@/middleware/models/product-master/ProductSize";
import { ProductBrand } from "@/middleware/models/product-master/ProductBrand";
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
}

interface ProductFormState {
  [key: string]: any;
  tagIds?: number[];
  owner?: string | null;
  fabricIds?: number[];
  category?: number;
  sub_category?: number;
  brand?: number;
  size?: number;
  hsn?: number;
  min_batch_qty?:number;
  classification?: number;
  is_bundle?: boolean;
}

interface BombingDataItem {
  sku: string;
  unit_of_measure: string;
  quantity: number;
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

  fabrics: ProductFabric[];
  setFabrics: (fabrics: ProductFabric[]) => void;
  categories: ProductCategory[];
  rawMaterialCategories: ProductCategory[];
  subCategories: ProductSubCategory[];
  brands: ProductBrand[];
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
}

const MessageAlert = ({ message }) => {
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
  brands,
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
}) => {
  const role = useStore((state) => state.user?.role);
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
  const priorityOptions = [
    { id: "B", name: "B" },
    { id: "MP", name: "MP" },
    { id: "MPG", name: "MPG" },
    { id: "PKG", name: "PKG" },
    { id: "RM", name: "RM" },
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

  const handleDragOver = useCallback((event: DragEvent) => {
    event.preventDefault();
  }, []);

  const handleDrop = useCallback(
    (event: DragEvent) => {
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
      <DialogTrigger asChild>
        {(role === 1 || role === 7 || role === 2) && (
          <Button>Create Product</Button>
        )}
      </DialogTrigger>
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
                {fields
                  .filter((field) => REQUIRED_FIELDS_NAMES.includes(field.name))
                  .map((fieldConfig) => (
                    <div className="space-y-2" key={fieldConfig.name}>
                      <Label htmlFor={fieldConfig.name} className="required">
                        {fieldConfig.label}
                      </Label>
                      <Input
                        id={fieldConfig.name}
                        type={fieldConfig.type === "number" ? "number" : "text"}
                        value={formState[fieldConfig.name] ?? ""}
                        onChange={(e) => {
                          let value = e.target.value;
                          if (fieldConfig.name === "sku") {
                            value = value.toUpperCase();
                          }
                          handleFormChange(fieldConfig.name, value);
                        }}
                      />
                    </div>
                  ))}
                {fields
                  .filter(
                    (field) =>
                      ![
                        "sku",
                        "cop",
                        "brand",
                        "category",
                        "sub_category",
                        "size",
                        "hsn",
                        "classification",
                        "type",
                        "priority",
                        "status",
                        "fabricIds",
                        "tagIds",
                        "description",
                        "remark",
                        "preferred_vendor_id",
                      ].includes(field.name),
                  )
                  .map((fieldConfig) => (
                    <div className="space-y-2" key={fieldConfig.name}>
                      <Label htmlFor={fieldConfig.name}>{fieldConfig.label}</Label>
                      {fieldConfig.type === "select" ? (
                        <Combobox
                          options={(fieldConfig as any).options.map(
                            (opt: string) => ({
                              value: opt,
                              label: opt,
                            }),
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
                          type={fieldConfig.type === "number" ? "number" : "text"}
                          value={formState[fieldConfig.name] ?? ""}
                          onChange={(e) => {
                            let v = e.target.value;
                            if (fieldConfig.name === "sku") v = v.toUpperCase();
                            handleFormChange(fieldConfig.name, v);
                          }}
                        />
                      )}
                    </div>
                  ))}
              </div>
              {textareaFields.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {textareaFields.map((fieldConfig) => (
                    <div className="space-y-2" key={fieldConfig.name}>
                      <Label htmlFor={fieldConfig.name}>{fieldConfig.label}</Label>
                      <Textarea
                        id={fieldConfig.name}
                        value={formState[fieldConfig.name] ?? ""}
                        onChange={(e) =>
                          handleFormChange(fieldConfig.name, e.target.value)
                        }
                      />
                    </div>
                  ))}
                </div>
              )}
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
              <div className="space-y-2">
                <Label>Fabrics</Label>
                <MultiSelect
                  options={fabrics.map((item) => ({
                    value: String(item.id),
                    label: `${item.code} - ${item.name}`,
                  }))}
                  selected={
                    formState.fabricIds?.map((id: number) => {
                      const fabric = fabrics.find((f) => f.id === id);
                      return {
                        value: String(id),
                        label: fabric ? `${fabric.code} - ${fabric.name}` : "",
                      };
                    }) ?? []
                  }
                  onChange={(selected) =>
                    handleFormChange(
                      "fabricIds",
                      selected.map((s) => Number(s.value)),
                    )
                  }
                  placeholder="Select fabrics..."
                />
              </div>
              <div className="space-y-2">
                <Label>Preferred Vendors</Label>
                <MultiSelect
                  options={allVendors.map((vendor) => ({
                    value: String(vendor.id),
                    label: vendor.name,
                  }))}
                  selected={
                    formState.preferred_vendor_ids?.map((id: number) => {
                      const vendor = allVendors.find((v) => v.id === id);
                      return {
                        value: String(id),
                        label: vendor ? vendor.name : "",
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
              <div className="space-y-2">
                <Label>Procurement Types</Label>
                <MultiSelect
                  options={(procurementTypes ?? []).map((type) => ({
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
                    handleFormChange(
                      "procurement_type_ids",
                      selected.map((s) => Number(s.value)),
                    )
                  }
                  placeholder="Select procurement types..."
                />
              </div>

              <div className="space-y-2">
  <Label className="font-semibold flex items-center gap-1">
    Min Batch Size (MFG) 
    <span className="text-[0.7rem] text-muted-foreground font-normal">(Default: 1)</span>
  </Label>
  <Input
    type="number"
    min="1"
    placeholder="e.g. 7"
    value={formState.min_batch_qty || ""}
    onChange={(e) => {
      const val = e.target.value === "" ? 1 : Number(e.target.value);
      handleFormChange("min_batch_qty", val);
    }}
    className="w-full"
  />
</div>
              {[
                { label: "Category", name: "category", options: categories },
                {
                  label: "RM Category",
                  name: "rm_category_id",
                  options: rawMaterialCategories,
                },
                {
                  label: "Sub Category",
                  name: "sub_category",
                  options: subCategories,
                },
                { label: "Brand", name: "brand", options: brands },
                { label: "Size", name: "size", options: sizes },
                {
                  label: "HSN",
                  name: "hsn",
                  options: hsnCodes.map((h) => ({
                    id: h.id,
                    name: `${h.code} - ${h.tax}%`,
                  })),
                },
                {
                  label: "Classification",
                  name: "classification",
                  options: classification,
                },
                { label: "Status", name: "status", options: statusOptions },
                { label: "Type", name: "type", options: typeOptions },
                {
                  label: "Class (Priority)",
                  name: "priority",
                  options: priorityOptions,
                },
                { label: "Value", name: "value", options: valueOptions },
                {
                  label: "Utilization",
                  name: "utilization",
                  options: utilizationOptions,
                },
              ].map(({ label, name, options }) => {
                // --- START CONDITIONAL LOGIC ---

                // 1. Hide "RM Category" if the product type is NOT raw_material
                if (name === "rm_category_id" && formState.type !== "raw_material")
                  return null;

                // 2. Hide standard "Category" if the product type IS raw_material
                if (name === "category" && formState.type === "raw_material")
                  return null;

                // 3. Hide "Sub Category" if raw material (since RM doesn't use sub-categories)
                if (name === "sub_category" && formState.type === "raw_material")
                  return null;

                // --- END CONDITIONAL LOGIC ---

                return (
                  <div className="space-y-2" key={name}>
                    <Label>{label}</Label>
                    <Combobox
                      options={(options || []).map((opt) => ({
                        value: String(opt.id),
                        label: (opt as any).name ?? (opt as any).code ?? "Unnamed",
                      }))}
                      value={formState[name] ? String(formState[name]) : ""}
                      onChange={(value) => handleFormChange(name, value)}
                      placeholder={`Select ${label}`}
                      searchPlaceholder={`Search ${label}`}
                      disabled={
                        name === "sub_category" &&
                        (!formState.category || formState.category === 0)
                      }
                      widthClass="w-full"
                    />
                  </div>
                );
              })}
              <div className="space-y-2 flex h-10">
                <div className="flex items-center space-x-2 p-2 border rounded-md h-10 w-full">
                  <input
                    type="checkbox"
                    id="is_bundle"
                    checked={formState.is_bundle ?? false}
                    onChange={(e) =>
                      handleFormChange("is_bundle", e.target.checked)
                    }
                    className="h-4 w-4 text-primary rounded border-gray-300 focus:ring-primary cursor-pointer"
                  />
                  <Label
                    htmlFor="is_bundle"
                    className="font-medium text-sm cursor-pointer"
                  >
                    Is Product Bundle?
                  </Label>
                </div>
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
        <BOMForm
          bomingSkus={bomingSkus}
          bombingFormState={bombingFormState}
          handleBombingFormChange={handleBombingFormChange}
          isLoadingSkus={isLoadingSkus}
          bombingMessage={bombingMessage}
          isBundle={formState.is_bundle ?? false}
          // We can also pass the product type, which is relevant for the BOM list visibility:
          parentProductType={formState.type}
        />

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
