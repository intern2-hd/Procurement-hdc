import { ChangeEvent, FC } from "react";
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

import { ProductFabric } from "@/middleware/models/product-master/ProductFabric";
import { ProductCategory } from "@/middleware/models/product-master/ProductCategory";
import { ProductSubCategory } from "@/middleware/models/product-master/ProductSubCategory";
import { ProductSize } from "@/middleware/models/product-master/ProductSize";
import { ProductBrand } from "@/middleware/models/product-master/ProductBrand";
import { HsnCode } from "@/middleware/models/product-master/HsnCode";
import { ProductClassification } from "@/middleware/models/product-master/ProductClassification";
import { ProductTag } from "@/middleware/models/product-master/ProductTag"; // Import ProductTag
import { ImagePlus } from "lucide-react";
import { FaSpinner } from "react-icons/fa";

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

interface ProductFormDialogProps {
  open: boolean;
  setOpen: (open: boolean) => void;
  formState: ProductFormState;
  handleFormChange: (key: any, value: any) => void;
  handleImageChange: (e: ChangeEvent<HTMLInputElement>) => void;
  handleSave: () => void;
  imagePreviews: string[];

  tags: ProductTag[]; // Changed to ProductTag[]
  setTags: (tags: ProductTag[]) => void;
  fabrics: ProductFabric[];
  setFabrics: (fabrics: ProductFabric[]) => void;
  categories: ProductCategory[];
  subCategories: ProductSubCategory[];
  brands: ProductBrand[];
  sizes: ProductSize[];
  hsnCodes: HsnCode[];
  classification: ProductClassification[];

  fields: FormFieldConfig[]; // Now accepts the array of field configs
  isSubmitting: boolean;
}

// Define required fields for rendering 'required' label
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
  fields, // The array of field configurations
  isSubmitting,
}) => {
  const role = useStore((state) => state.user?.role);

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
            {/* Left Panel: Text, Number, and Textarea Fields */}
            <div className="col-span-1 md:col-span-2 px-4 md:px-6 py-4 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* Render text and number fields */}
                {/* Required fields first */}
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

                {/* Optional fields next */}
                {fields
                  .filter(
                    (field) =>
                      ![
                        "sku",
                        "name",
                        "mrp",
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

              {/* Render textarea fields */}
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

            {/* Right Panel */}
            <div className="col-span-1 px-4 md:px-6 py-4 md:border-l space-y-4">
              {/* Image Preview Carousel */}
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

              {/* Tags */}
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

              {/* Fabrics */}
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

              {/* Combobox Dropdowns */}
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

        <DialogFooter className="px-4 md:px-6 py-3 md:py-4 border-t">
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button onClick={handleSave}>
            {isSubmitting ? (
              <>
                <FaSpinner className="animate-spin mr-2" /> {/* spinner icon */}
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
