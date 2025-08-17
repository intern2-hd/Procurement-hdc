import { ChangeEvent, FC, useState } from "react";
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
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
} from "@/components/ui/carousel";
import { Table, TableHeader, TableRow, TableHead, TableBody, TableCell } from '@/components/ui/table';


import { ProductFabric } from "@/middleware/models/product-master/ProductFabric";
import { ProductCategory } from "@/middleware/models/product-master/ProductCategory";
import { ProductSubCategory } from "@/middleware/models/product-master/ProductSubCategory";
import { ProductSize } from "@/middleware/models/product-master/ProductSize";
import { ProductBrand } from "@/middleware/models/product-master/ProductBrand";
import { HsnCode } from "@/middleware/models/product-master/HsnCode";
import { ProductClassification } from "@/middleware/models/product-master/ProductClassification";
import { ProductTag } from "@/middleware/models/product-master/ProductTag";
import { ImagePlus, Check, X } from "lucide-react";
import { FaSpinner } from "react-icons/fa";
import { ProductBombingSku } from "@/middleware/services/product-master/ProductBomingService";


import ImageBombingCarouselDialog from "./ui/ImageBombingCarouselDialog";



// Define the type for the form field configuration
interface FormFieldConfig {
  name: string;
  label: string;
  type: string;
  initialValue: any;
}

interface ProductFormState {
  [key: string]: any;
  tagIds?: number[];
  fabricIds?: number[];
  category?: number;
  sub_category?: number;
  brand?: number;
  size?: number;
  hsn?: number;
  classification?: number;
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
}

type BombingFormState = {
  bombingData: BombingData[];
  selectedSkus: string[];
}

// Define the type for the MessageAlert component's prop
type MessageState = {
  type: 'success' | 'error';
  text: string;
}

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

  tags: ProductTag[];
  setTags: (tags: ProductTag[]) => void;
  fabrics: ProductFabric[];
  setFabrics: (fabrics: ProductFabric[]) => void;
  categories: ProductCategory[];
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


      image_url: string


    }[];
    
  };
  bomingSkus: ProductBombingSku[];
  bombingMessage: MessageState | null;
  classification: ProductClassification[];
  isLoadingSkus: boolean;
  handleBombingFormChange: (key: string, value: any) => void;
  
  fields: FormFieldConfig[];
  isSubmitting: boolean;
}

const MessageAlert = ({ message }) => {
  if (!message) return null;
  return (
    <div
      className={`p-4 rounded-lg flex items-center space-x-3 transition-all duration-300 ease-in-out transform ${
        message.type === 'success'
          ? 'bg-green-100 text-green-700 border border-green-200 shadow-sm'
          : 'bg-red-100 text-red-700 border border-red-200 shadow-sm'
      }`}
    >
      <div className="flex-shrink-0">
        {message.type === 'success' ? (
          <Check className="h-5 w-5 text-green-500" />
        ) : (
          <X className="h-5 w-5 text-red-500" />
        )}
      </div>
      <p className="text-sm font-medium">{message.text}</p>
    </div>
  );
};

const REQUIRED_FIELDS_NAMES = ["sku", "name", "mrp", "cop"];

export const ProductFormDialog: FC<ProductFormDialogProps> = ({
  open,
  setOpen,
  formState,
  handleFormChange,
  handleImageChange,
  handleSave,
  imagePreviews,
  tags,
  fabrics,
  categories,
  subCategories,
  brands,
  sizes,
  hsnCodes,
  classification,
  fields,
  isSubmitting,
  bombingFormState,
  handleBombingFormChange,
  bomingSkus,
  
  bombingMessage,
  isLoadingSkus, // Add the isLoadingSkus prop here
}) => {
  const role = useStore((state) => state.user?.role);

  const statusOptions = [
    { id: "active", name: "Active" },
    { id: "inactive", name: "Inactive" },
    { id: "discontinued", name: "Discontinued" },
  ];
  const typeOptions = [
    { id: "finished_goods", name: "Finished Goods" },
    { id: "raw_material", name: "Raw Material" },
    { id: "packaging", name: "Packaging" },
    { id: "in_house", name: "In-house" },
  ];
  const priorityOptions = [
    { id: "B", name: "B" },
    { id: "MP", name: "MP" },
    { id: "MPG", name: "MPG" },
    { id: "PKG", name: "PKG" },
    { id: "RM", name: "RM" },
  ];

  const textareaFields = fields.filter((field) =>
    ["description", "remark"].includes(field.name)
  );



const [isCarouselOpen, setIsCarouselOpen] = useState(false);
const [carouselImages, setCarouselImages] = useState<string[]>([]);
const [initialImageIndex, setInitialImageIndex] = useState(0);


const handleOpenCarousel = (imageUrlsString: string) => {
    // 1. Split the string by the comma to get an array of URL strings.
    // 2. Use .map() to trim any whitespace from each URL.
    const urls = imageUrlsString.split(',').map(url => url.trim());
    
    // Pass the entire array to the state.
    setCarouselImages(urls);
    setIsCarouselOpen(true);
};



  const handleSkuBombingChange = (selectedValues: any) => {
    const options = selectedValues.map(item => item.value);
    handleBombingFormChange('selectedSkus', options);

    if (options.length > 0) {
      const firstSelectedSku = bomingSkus.find(sku => sku.sku === options[0]);
      if (firstSelectedSku) {
        handleBombingFormChange('unitOfMeasure', firstSelectedSku.unit_of_measure);
      }
    } else {
      handleBombingFormChange('unitOfMeasure', '');
    }
  };

const handleSkuBombingChangeWithTable = (selectedItems:any) => {
    // The previous implementation used a flat array of SKUs.
    // The new approach will use an array of objects for better data handling.
    
    // Get the current selected SKUs from the multi-select
    const currentSelectedSkus = selectedItems.map(item => item.value);

    // Filter out SKUs that are no longer selected
    // The fix: Use the logical OR operator (||) to provide a default empty array
    // if bombingFormState.bombingData is undefined.
    const newBombingData = (bombingFormState.bombingData || []).filter(item => currentSelectedSkus.includes(item.sku));
    
    // Add any new SKUs that were just selected
    currentSelectedSkus.forEach(sku => {
      if (!newBombingData.find(item => item.sku === sku)) {
        const selectedSkuData = bomingSkus.find(item => item.sku === sku);
        if (selectedSkuData) {
          newBombingData.push({
            sku: sku,
            unit_of_measure: selectedSkuData.unit_of_measure,


            quantity: 0,
            image_url: selectedSkuData.image_url


          });
        }
      }
    });

    // Call the original handler to update the form state with the new array
    handleBombingFormChange('bombingData', newBombingData);
    handleSkuBombingChange(selectedItems); // Update the selected SKUs in the parent state
  };

  // New handler to update the quantity for a specific SKU in the table
  const handleQuantityChange = (skuToUpdate:any, newQuantity:any) => {
    const updatedBombingData = bombingFormState.bombingData.map(item =>
      item.sku === skuToUpdate ? { ...item, quantity: Number(newQuantity) } : item
    );
    handleBombingFormChange('bombingData', updatedBombingData);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {role === 1 && <Button>Create Product</Button>}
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
                        onChange={(e) =>
                          handleFormChange(fieldConfig.name, e.target.value)
                        }
                      />
                    </div>
                  ))}
                {fields
                  .filter(
                    (field) =>
                      ![
                        "sku", "name", "mrp", "cop", "brand", "category", "sub_category",
                        "size", "hsn", "classification", "type", "priority", "status",
                        "fabricIds", "tagIds", "description", "remark",
                      ].includes(field.name)
                  )
                  .map((fieldConfig) => (
                    <div className="space-y-2" key={fieldConfig.name}>
                      <Label htmlFor={fieldConfig.name}>{fieldConfig.label}</Label>
                      <Input
                        id={fieldConfig.name}
                        type={fieldConfig.type === "number" ? "number" : "text"}
                        value={formState[fieldConfig.name] ?? ""}
                        onChange={(e) =>
                          handleFormChange(fieldConfig.name, e.target.value)
                        }
                      />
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
                  <div className="relative w-full">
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
                  </div>
                ) : (
                  <div className="flex items-center justify-center h-48 bg-muted rounded-md">
                    <p className="text-muted-foreground">No images available</p>
                  </div>
                )}
                <div className="pt-2">
                  <input
                    type="file"
                    id="imageInput"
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
                </div>
              </div>
              <div className="space-y-2">
                <Label>Tags</Label>
                <MultiSelectTag
                  selectedIds={formState.tagIds ?? []}
                  onChange={(selectedIds) =>
                    handleFormChange("tagIds", selectedIds)
                  }
                  placeholder="Select tags..."
                  options={tags.map((tag) => ({
                    value: String(tag.id),
                    label: tag.name ?? "",
                  }))}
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
                      selected.map((s) => Number(s.value))
                    )
                  }
                  placeholder="Select fabrics..."
                />
              </div>
              {[
                { label: "Category", name: "category", options: categories },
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
              ].map(({ label, name, options }) => (
                <div className="space-y-2" key={name}>
                  <Label>{label}</Label>
                  <Combobox
                    options={options.map((opt) => ({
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
              ))}
            </div>
          </div>
        </div>
         <div className="space-y-4 pt-4 border-t mt-4 px-4 md:px-6">


      <h3 className="text-lg font-semibold">Bill Of Material</h3>


      <MessageAlert message={bombingMessage} />
      <div className="space-y-2">
        <Label htmlFor="bombingSkus">SKUs</Label>
        {isLoadingSkus ? (
          <div className="w-full flex items-center justify-center p-4 bg-gray-100 rounded-md">
            <FaSpinner className="animate-spin text-gray-500 mr-2" />
            <span className="text-gray-500">Loading SKUs...</span>
          </div>
        ) : (
          <MultiSelect
            options={(bomingSkus ?? []).map((item) => ({ value: item.sku, label: item.sku }))}
            selected={((bombingFormState?.bombingData ?? []).map(item => ({ value: item.sku, label: item.sku })))}
            onChange={handleSkuBombingChangeWithTable}
            placeholder="Select SKUs..."
          />
        )}
      </div>


      {/* Conditionally render the table if SKUs are selected */}
      {bombingFormState?.bombingData?.length > 0 && (
        <div className="space-y-2">
          <h4 className="font-medium">Selected SKUs</h4>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>SKU</TableHead>
                <TableHead>Unit of Measure</TableHead>
                <TableHead>Quantity</TableHead>

                <TableHead>Images</TableHead>

              </TableRow>
            </TableHeader>
            <TableBody>
              {bombingFormState.bombingData.map((item) => (
                <TableRow key={item.sku}>
                  <TableCell>{item.sku}</TableCell>
                  <TableCell>{item.unit_of_measure}</TableCell>
                  <TableCell>
                    <Input
                      type="number"
                      value={item.quantity}
                      onChange={(e) => handleQuantityChange(item.sku, e.target.value)}
                      className="w-24"
                    />
                  </TableCell>

                  <TableCell> 
        {item.image_url ? (
          <img
            src={item.image_url}
            alt={item.sku}
            className="w-12 h-12 object-cover cursor-pointer rounded-md"
            onClick={() => handleOpenCarousel(item.image_url)}
            onError={(e) => {
              e.currentTarget.src = "https://placehold.co/48x48/e2e8f0/7b7b7b?text=N/A";
            }}
          />
        ) : (
          <div className="w-12 h-12 bg-gray-200 flex items-center justify-center rounded-md text-xs text-gray-500">N/A</div>
        )}
      </TableCell>

                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>

    
<ImageBombingCarouselDialog
    open={isCarouselOpen}
    onOpenChange={setIsCarouselOpen}
    images={carouselImages}
/>


      {/* Conditionally render the table if SKUs are selected */}
      {bombingFormState?.bombingData?.length > 0 && (
        <div className="space-y-2">
          <h4 className="font-medium">Selected SKUs</h4>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>SKU</TableHead>
                <TableHead>Unit of Measure</TableHead>
                <TableHead>Quantity</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {bombingFormState.bombingData.map((item) => (
                <TableRow key={item.sku}>
                  <TableCell>{item.sku}</TableCell>
                  <TableCell>{item.unit_of_measure}</TableCell>
                  <TableCell>
                    <Input
                      type="number"
                      value={item.quantity}
                      onChange={(e) => handleQuantityChange(item.sku, e.target.value)}
                      className="w-24"
                    />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
        <DialogFooter className="px-4 md:px-6 py-3 md:py-4 border-t">
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button onClick={handleSave}>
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
