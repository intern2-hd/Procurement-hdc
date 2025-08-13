"use client";
import { useEffect, useState } from "react";
import { useRouter, useParams } from "next/navigation";
import useStore from "@/stores/authStore";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Input } from "@/components/ui/input";
import { MultiSelectTag } from "@/components/ui/tags";
import {
  ProductCategoriesService,
  ProductSizesService,
  ProductSubCategoriesService,
  ProductsService,
  ProductFabricsService,
  ProductTagsService,
  ProductCategory,
  ProductBrandsService,
  HsnCodesService,
  ProductClassificationsService,
  ProductsImageService,
   // Added to fetch BOM data
} from "@/middleware";
import { ProductBomingService } from "@/middleware/services/product-master/ProductBomingService";
import { ChevronLeft } from "lucide-react";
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
import { z } from "zod";
import { Combobox } from "@/components/ui/combobox";
import { MultiSelect } from "@/components/ui/multi-select";
import { ProductFabric } from "@/middleware/models/product-master/ProductFabric";
import { ProductTag } from "@/middleware/models/product-master/ProductTag";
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

// Zod schema for product form
const productSchema = z.object({
  sku: z.string().min(1, "SKU is required"),
  id: z.number().optional(),

  // Required fields
  name: z.string().min(1, "Name is required"),
  mrp: z.number().min(0, "MRP is required"),
  cop: z.number().min(0, "COP is required"),

  // Nullable optional fields based on selectedX logic
  brand: z.number().nullable().optional(),
  category: z.number().nullable().optional(),
  sub_category: z.number().nullable().optional(),
  size: z.number().nullable().optional(),
  hsn: z.number().nullable().optional(),
  classification: z.number().nullable().optional(),

  barcode: z.string().nullable().optional(),
  fnsku: z.string().nullable().optional(),
  asin: z.string().nullable().optional(),
  myntra_style_id: z.string().nullable().optional(),
  nykaa_style_id: z.string().nullable().optional(),
  nykaa_fashion_style_id: z.string().nullable().optional(),
  color: z.string().nullable().optional(),
  fabricIds: z.array(z.number()).nullable().optional(),
  tagIds: z.array(z.number()).nullable().optional(),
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
  vendor_lead_time: z.number().nullable().optional(),
  moq: z.number().nullable().optional(),
  status: z.string().nullable().optional(),
  type: z.string().nullable().optional(),
  priority: z.string().nullable().optional(),
});

type ProductForm = z.infer<typeof productSchema>;

export default function ProductViewPage() {
  const router = useRouter();
  const params = useParams();
  const productParamsid = params?.id as string;
  const id = Number(productParamsid);

  // Loaded dropdowns
  let { globalbrands, globalhsnCodes, globalclassifications } =
    useProductDropdownStore();

  const [product, setProduct] = useState<any | null>(null);
  const defaultFormState: ProductForm = {
    sku: "",
    fnsku: "",
    id: id,
    name: "",
    brand: 0,
    category: 0,
    sub_category: 0,
    barcode: "",
    asin: "",
    myntra_style_id: "",
    nykaa_style_id: "",
    nykaa_fashion_style_id: "",
    color: "",
    size: 0,
    hsn: 0,
    fabricIds: [],
    tagIds: [],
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
    description: "",
    remark: "",
    vendor_lead_time: 0,
    moq: 0,
    status: "",
    type: "",
    priority: "",
  };

  const validationToken = useStore((state) => state.validationToken);
  const [formState, setFormState] = useState<ProductForm>(defaultFormState);
  const [categories, setCategories] = useState<ProductCategory[]>([]);
  const [subCategories, setSubCategories] = useState([]);
  const [brands, setBrands] = useState<any[]>([]);
  const [sizes, setSizes] = useState<ProductSize[]>([]);
  const [hsnCodes, setHsnCodes] = useState<any[]>([]);
  const [classifications, setClassifications] = useState<any[]>([]);
  const [fabrics, setFabrics] = useState<ProductFabric[]>([]);
  const [selectedFabrics, setSelectedFabrics] = useState<number[]>([]);
  const [productFabrics, setProductFabrics] = useState<any[]>([]);
  const [selectedTags, setSelectedTags] = useState<number[]>([]);
  const [productTags, setProductTags] = useState<ProductTag[]>([]);
  const [isEditing, setIsEditing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);

  // New state to hold product bombing data
  const [productBombingData, setProductBombingData] = useState<any[]>([]);

  const formFieldConfigs = [
    { name: "sku", label: "SKU", type: "text" },
    { name: "fnsku", label: "FNSKU(amazon)", type: "text" },
    { name: "name", label: "Name", type: "text" },
    { name: "description", label: "Description", type: "text" },
    { name: "barcode", label: "EAN(barcode)", type: "text" },
    { name: "asin", label: "ASIN(Amazon)", type: "text" },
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
    { name: "landing_price", label: "Langing Price", type: "number" },
    { name: "cogs", label: "Cogs", type: "number" },
    { name: "unit_of_measure", label: "Unit of Measure", type: "text" },
    { name: "material", label: "Material", type: "text" },
    { name: "weight", label: "Weight", type: "number" },
    { name: "height_dimension", label: "Height", type: "number" },
    { name: "width_dimension", label: "Width", type: "number" },
    { name: "length_dimension", label: "Length", type: "number" },
    { name: "remark", label: "Remark", type: "text" },
    { name: "vendor_lead_time", label: "Vendor lead time", type: "number" },
    { name: "moq", label: "MOQ", type: "number" },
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
    { id: "in_house", name: "In-house" },
  ];
  const priorityOptions = [
    { id: "B", name: "B" },
    { id: "MP", name: "MP" },
    { id: "MPG", name: "MPG" },
    { id: "PKG", name: "PKG" },
    { id: "RM", name: "RM" },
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

  const selectedCategory: any = categories.find(
    (cat: any) => cat.id === product?.category
  );
  const selectedSubcategory: any = subCategories.find(
    (sub: any) => sub.id === product?.sub_category
  );
  const selectedBrand: any = brands.find((b: any) => b.id === product?.brand);
  const selectedSize: any = sizes.find((s: any) => s.id === product?.size);
  const selectedHsn: any = hsnCodes.find((h: any) => h.id === product?.hsn);
  const selectedClassification: any = classifications.find(
    (c: any) => c.id === product?.classification
  );
  const selectedStatus: any = statusOptions.find(
    (s: any) => s.id == product?.status
  );
  const selectedType: any = typeOptions.find((t: any) => t.id == product?.type);
  const selectedPriority: any = priorityOptions.find(
    (p: any) => p.id == product?.priority
  );

  // as we have shopify urls and not local endpoints
  // const getFullImageUrl = (path: string) => `${OpenAPI.BASE}${path}`;
  const getFullImageUrl = (path: string) => `${path}`;
  const imageUrls = product?.image_url
    ? product.image_url
        .split(",")
        .filter((path: string) => path.trim() !== "")
        .map((path: string) => getFullImageUrl(path.trim()))
    : [];

  // Load dropdowns of the product
  const loadDropdowns = async () => {
    if (globalhsnCodes.length == 0) {
      [globalbrands, globalhsnCodes, globalclassifications] = await Promise.all([
        ProductBrandsService.getBrands(),
        HsnCodesService.getCodes(),
        ProductClassificationsService.getClassifications(),
      ]);
    }

    const [cats, szs, fabs] = await Promise.all([
      ProductCategoriesService.getProductCategories(),
      ProductSizesService.getSizes(),
      ProductFabricsService.getProductFabrics(),
      ProductTagsService.getProductTags(),
    ]);
    setCategories(cats);
    setBrands(globalbrands);
    setSizes(szs);
    setHsnCodes(globalhsnCodes);
    setClassifications(globalclassifications);
    setFabrics(fabs);
  };

  const loadProductFabrics = async (productId: number) => {
    try {
      const response = await ProductFabricsService.getProductFabricList(
        productId
      );

      if (response && Array.isArray(response.fabrics)) {
        setProductFabrics(response.fabrics);
        const fabricIds = response.fabrics.map((fabric: any) => fabric.id);
        setSelectedFabrics(fabricIds);
        setFormState((prev: any) => ({
          ...prev,
          fabricIds: fabricIds,
        }));
      }
    } catch (error) {
      console.error("Failed to load product fabrics", error);
      const message = error instanceof Error ? error.message : "Unknown error";
      toast.error(`Failed to load product fabrics: ${message}`);
      setProductFabrics([]);
      setSelectedFabrics([]);
    }
  };

  const loadProductTags = async (productId: number) => {
    try {
      const response = await ProductTagsService.getProductTagList(productId);

      if (response && Array.isArray(response.tags)) {
        setProductTags(response.tags);
        const tagIds = response.tags.map((tag: any) => tag.id);
        setSelectedTags(tagIds);
        setFormState((prev: any) => ({
          ...prev,
          tagIds: tagIds,
        }));
      }
    } catch (error) {
      console.error("Failed to load product tags", error);
      const message = error instanceof Error ? error.message : "Unknown error";
      toast.error(`Failed to load product tags: ${message}`);
      setProductTags([]);
      setSelectedTags([]);
    }
  };

  // New function to load the BOM data
  const loadProductBombingData = async (productId: number) => {
    try {
      const data = await ProductBomingService.getBomingByProductId(
        productId
      );
      setProductBombingData(data);
      console.log(data);
    } catch (error) {
      console.error("Failed to load product BOM data", error);
      const message = error instanceof Error ? error.message : "Unknown error";
      toast.error(`Failed to load product BOM data: ${message}`);
      setProductBombingData([]);
    }
  };

  useEffect(() => {
    if (!id) return;
    ProductsService.getProductGet(Number(id))
      .then(async (data) => {
        if (!data) return router.replace("/404");
        setProduct(data);
        setFormState(data);
        await loadDropdowns();

        if (data.category) {
          const subs = await ProductSubCategoriesService.postProductSubCategories(
            data.category
          );
          setSubCategories(subs || []);
        }

        // Load fabrics, tags, and BOM data after setting product data
        await loadProductFabrics(id);
        await loadProductTags(id);
        await loadProductBombingData(id); // Call the new function
      })
      .finally(() => setLoading(false));
  }, [id]);

  // Fetch subcategories when category changes
  useEffect(() => {
    if (!formState?.category) return;
    ProductSubCategoriesService.postProductSubCategories(formState.category).then(
      (subs: any) => setSubCategories(subs || [])
    );
  }, [formState?.category]);

  const handleChange = (field: keyof ProductForm, value: any) => {
    setFormState((prev: any) => ({ ...prev, [field]: value }));
  };
  const handleEditToggle = () => setIsEditing(true);
  const handleCancel = () => {
    setFormState(product);
    loadProductFabrics(id); // Reset to original fabrics
    loadProductTags(id);
    setIsEditing(false);
  };

  const handleSave = async () => {
    try {
      // Validate current form state before saving
      const parsedForm = productSchema.parse({
        ...formState,
        fabricIds: selectedFabrics,
        tagIds: selectedTags,
      });
      // Change the strucutre for compatibility
      const adjustedForm = {
        ...parsedForm,
        brand: String(parsedForm.brand),
        category: String(parsedForm.category),
        sub_category: String(parsedForm.sub_category),
        hsn: String(parsedForm.hsn),
        classification: String(parsedForm.classification),
        size: String(parsedForm.size),
        status: String(parsedForm.status),
        type: String(parsedForm.type),
        priority: String(parsedForm.priority),
      };

      // Send to backend
      const updated = await ProductsService.patchProductEdit(adjustedForm);
      // Update product display and form state with fully populated structure
      setProduct(updated);

      // Merge updated with defaultFormState to avoid any undefined/null issues
      setFormState(updated);

      // Reload related data
      await loadProductFabrics(id);
      await loadProductTags(id);

      // Exit edit mode
      setIsEditing(false);
      toast.success("Product updated successfully");
    } catch (err: any) {
      console.error("Failed to save product:", err);
      toast.error(err.message || "Failed to save product");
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
            {[...Array(6)].map((_, i) => (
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

  // Prepare fabric options for MultiSelect
  const fabricOptions = fabrics.map((fabric: any) => ({
    label: `${fabric.code} - ${fabric.name}`,
    value: String(fabric.id),
  }));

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
              <Button onClick={handleSave}>Save Changes</Button>
              <Button variant="outline" onClick={handleCancel}>
                Cancel
              </Button>
            </>
          ) : (
            <>
              <Button variant="outline" onClick={handleEditToggle}>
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
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Product Details</CardTitle>
        </CardHeader>

        <div className="flex flex-col lg:flex-row gap-6 px-6 pb-6">
          {/* Left Side: Product Details */}
          <div className="flex-1 space-y-4">
            {formFieldConfigs.map((field) => (
              <div key={field.name} className="space-y-2">
                <Label className="font-semibold">{field.label}:</Label>
                {isEditing ? (
                  <Input
                    type={field.type}
                    value={formState?.[field.name] ?? ""}
                    onChange={(e) =>
                      handleChange(
                        field.name as keyof ProductForm,
                        field.type === "number"
                          ? Number(e.target.value)
                          : e.target.value
                      )
                    }
                  />
                ) : (
                  <p className="text-muted-foreground">
                    {product?.[field.name] !== "" && product?.[field.name] !== 0
                      ? product?.[field.name]
                      : "No data found"}
                  </p>
                )}
              </div>
            ))}
          </div>

          {/* Right Side: Dropdowns */}
          <div className="flex-1 space-y-4">
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label className="font-semibold">Category:</Label>
                {isEditing ? (
                  <Combobox
                    options={categories.map((cat: any) => ({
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
                <Label className="font-semibold">Subcategory:</Label>
                {isEditing ? (
                  <Combobox
                    options={subCategories.map((sub: any) => ({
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
                <Label className="font-semibold">Brand:</Label>
                {isEditing ? (
                  <Combobox
                    options={brands.map((brand: any) => ({
                      label: brand.name,
                      value: String(brand.id),
                    }))}
                    value={formState.brand ? String(formState.brand) : undefined}
                    onChange={(value) => handleChange("brand", Number(value))}
                    placeholder="Select brand"
                  />
                ) : (
                  <p className="text-muted-foreground">
                    {selectedBrand?.name ?? "N/A"}
                  </p>
                )}
              </div>

              <div className="space-y-2">
                <Label className="font-semibold">Size:</Label>
                {isEditing ? (
                  <Combobox
                    options={sizes.map((size: any) => ({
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
                    options={hsnCodes.map((hsn: any) => ({
                      label: `${hsn.code} - ${hsn.tax}%`,
                      value: String(hsn.id),
                    }))}
                    value={formState.hsn ? String(formState.hsn) : undefined}
                    onChange={(value) => handleChange("hsn", Number(value))}
                    placeholder="Select HSN code"
                  />
                ) : (
                  <p className="text-muted-foreground">
                    {selectedHsn?.code ?? "N/A"}
                  </p>
                )}
              </div>

              {/* Classification field */}
              <div className="space-y-2">
                <Label className="font-semibold">Classification:</Label>
                {isEditing ? (
                  <Combobox
                    options={classifications.map((cls: any) => ({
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

              {/* Fabrics MultiSelect */}
              <div className="space-y-2">
                <Label className="font-semibold">Fabrics:</Label>
                {isEditing ? (
                  <MultiSelect
                    options={fabricOptions}
                    selected={fabricOptions.filter((opt) =>
                      selectedFabrics.includes(Number(opt.value))
                    )}
                    onChange={(selected) => {
                      const fabricIds = selected.map((item) => Number(item.value));
                      setSelectedFabrics(fabricIds);
                      handleChange("fabricIds", fabricIds);
                    }}
                    placeholder="Select fabrics"
                  />
                ) : (
                  <p className="text-muted-foreground">
                    {productFabrics && productFabrics.length > 0
                      ? productFabrics.map((f: any) => f.name).join(", ")
                      : "No fabrics selected"}
                  </p>
                )}
              </div>
              <div className="space-y-2">
                <Label className="font-semibold">Collection:</Label>
                {isEditing ? (
                  <MultiSelectTag
                    selectedIds={selectedTags}
                    onChange={(newIds) => {
                      setSelectedTags(newIds);
                      handleChange("tagIds", newIds);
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

              {/* Status */}
              <div className="space-y-2">
                <Label className="font-semibold">Status:</Label>
                {isEditing ? (
                  <Combobox
                    options={statusOptions.map((status: any) => ({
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
                    options={typeOptions.map((type: any) => ({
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

              {/* Priority (Class) */}
              <div className="space-y-2">
                <Label className="font-semibold">Class (Priority):</Label>
                {isEditing ? (
                  <Combobox
                    options={priorityOptions.map((priority: any) => ({
                      label: priority.name,
                      value: String(priority.id),
                    }))}
                    value={
                      formState.priority ? String(formState.priority) : undefined
                    }
                    onChange={(value) => handleChange("priority", value)}
                    placeholder="Select Class"
                  />
                ) : (
                  <p className="text-muted-foreground">
                    {selectedPriority?.name ?? "N/A"}
                  </p>
                )}
              </div>
            </CardContent>
          </div>

          {/* Right Side: Carousel */}
          <div className="w-full lg:w-[400px] space-y-2">
            {imageUrls.length > 0 ? (
              <div className="relative w-full">
                <Carousel>
                  <CarouselContent>
                    {imageUrls.map((url: string, index: number) => (
                      <CarouselItem key={`${url}-${index}`} className="relative">
                        <img
                          src={url}
                          alt={`Product image ${index + 1}`}
                          className="w-full h-auto object-contain"
                        />
                      </CarouselItem>
                    ))}
                  </CarouselContent>
                  {imageUrls.length > 1 && (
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
          </div>
        </div>
      </Card>

      {/* New BOM Data Table Section */}
      <Card className="mt-6">
        <CardHeader>
          <CardTitle>Bill of Materials</CardTitle>
        </CardHeader>
        <CardContent>
          {productBombingData.length > 0 ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>SKU</TableHead>
                  <TableHead>Quantity</TableHead>
                  <TableHead>Unit of Measure</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {productBombingData.map((bomItem, index) => (
                  <TableRow key={index}>
                    <TableCell>{bomItem.sku}</TableCell>
                    <TableCell>{bomItem.quantity}</TableCell>
                    <TableCell>{bomItem.unit_of_measure}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <p className="text-muted-foreground text-center py-4">
              No Bill of Materials records found for this product.
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
