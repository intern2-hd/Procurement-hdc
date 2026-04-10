"use client";

import { useEffect, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { ProductsService, ProductsImageService } from "@/middleware";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { ImagePlus, Loader2, X } from "lucide-react";

export default function RawMaterialsListPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [categoryCode, setCategoryCode] = useState<string | null>(null);

  useEffect(() => {
    setCategoryId(searchParams.get("category_id"));
    setCategoryCode(searchParams.get("category_code"));
  }, [searchParams]);

  const [products, setProducts] = useState<any[]>([]);
  const [suggestedSeq, setSuggestedSeq] = useState(""); 
  const [loading, setLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [open, setOpen] = useState(false);

  // Form State
  const [form, setForm] = useState({
    sku: "",
    name: "",
    color: "",
    unit_of_measure: "PCS",
    rawmaterial_type: "",
    rawmaterial_size: "",
    cop: 0,
  });

  const [selectedImages, setSelectedImages] = useState<File[]>([]);
  const [previews, setPreviews] = useState<string[]>([]);

  // AUTO-GENERATING NAME LOGIC 
  // Runs whenever inputs change, but only if the user hasn't manually wiped the logic
  useEffect(() => {
    const parts = [
      form.sku,
      form.unit_of_measure,
      form.color,
      form.rawmaterial_type,
      form.rawmaterial_size,
      
    ].filter(part => part !== "" && part !== null && part !== undefined); 

    setForm(prev => ({
      ...prev,
      name: parts.join("-")
    }));
  }, [form.sku, form.unit_of_measure, form.color, form.rawmaterial_type, form.rawmaterial_size,]);

  const loadData = async () => {
    if (!categoryId || isNaN(Number(categoryId)) || Number(categoryId) <= 0) {
      return;
    }
    setLoading(true);
    try {
      const res = await ProductsService.getRawMaterialsByCategory(Number(categoryId));
      setProducts(res.products || []);
      setSuggestedSeq(res.next_sequence || "001");
    } catch (err) {
      console.error(err);
      toast.error("Failed to load raw materials");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [categoryId]);

  const handleRowClick = (id: number) => {
    router.push(`/product-master/products/${id}`);
  };

  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      const files = Array.from(e.target.files);
      setSelectedImages((prev) => [...prev, ...files]);
      const newPreviews = files.map((f) => URL.createObjectURL(f));
      setPreviews((prev) => [...prev, ...newPreviews]);
    }
  };

  const removeImage = (index: number) => {
    setSelectedImages(prev => prev.filter((_, i) => i !== index));
    setPreviews(prev => prev.filter((_, i) => i !== index));
  };

  const handleSave = async () => {
    if (!form.sku) return toast.error("SKU is required");
    if (!form.name) return toast.error("Product Name is required");
    
    setIsSubmitting(true);
    try {
      const newProduct = await ProductsService.postProductCreate({
        ...form,
        type: "raw_material",
        rm_category_id: categoryId ? Number(categoryId) : undefined,
      });

      if (selectedImages.length > 0) {
        const imgRes = await ProductsImageService.postProductImageImages(
          newProduct.id,
          selectedImages,
        );
        await ProductsService.patchProductEdit({
          id: newProduct.id,
          image_url: imgRes.image_urls.join(","),
        });
      }

      toast.success("Created successfully");
      setOpen(false);
      setForm({ sku: "", name: "", color: "", unit_of_measure: "PCS", rawmaterial_type: "", rawmaterial_size: "", cop: 0 });
      setSelectedImages([]);
      setPreviews([]);
      loadData();
    } catch (err: any) {
      toast.error(err.message || "Error saving");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="container py-8">
      <div className="flex justify-between items-center mb-6">
        <div>
          <h1 className="text-2xl font-bold">Raw Materials: {categoryCode}</h1>
          <p className="text-sm text-muted-foreground italic">System Sequence: {suggestedSeq}</p>
        </div>
        <Button onClick={() => setOpen(true)}>Create Raw Material</Button>
      </div>

      <div className="rounded-md border shadow-sm overflow-hidden">
        <Table>
          <TableHeader className="bg-muted/50">
            <TableRow>
              <TableHead className="w-[80px]">Image</TableHead>
              <TableHead>SKU</TableHead>
              <TableHead>Name</TableHead>
              <TableHead>Type</TableHead>
              <TableHead>Size</TableHead>
              <TableHead>Color</TableHead>
              <TableHead>UOM</TableHead>
              <TableHead className="text-right">Stock</TableHead>
              <TableHead className="text-right">COP</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={9} className="text-center py-10 text-muted-foreground">
                  <Loader2 className="h-6 w-6 animate-spin mx-auto mb-2" />
                  Loading materials...
                </TableCell>
              </TableRow>
            ) : products.length === 0 ? (
                <TableRow>
                    <TableCell colSpan={9} className="text-center py-10 text-muted-foreground">No products found for this category.</TableCell>
                </TableRow>
            ) : (
              products.map((p) => (
                <TableRow key={p.id} className="hover:bg-muted/50 cursor-pointer transition-colors">
                  <TableCell className="relative group w-[80px]" onClick={(e) => e.stopPropagation()}>
                    {p.image_url ? (
                      <div className="relative">
                        <img
                          src={p.image_url.split(",")[0]}
                          className="h-10 w-10 rounded-md object-cover border shadow-sm transition-transform duration-200 group-hover:scale-105"
                        />
                        <div className="fixed z-[100] hidden group-hover:block left-28 top-1/2 bg-white p-2 border shadow-2xl rounded-xl pointer-events-none -translate-y-1/2">
                          <img src={p.image_url.split(",")[0]} className="max-w-[300px] max-h-[300px] rounded-lg object-contain" />
                          <p className="mt-2 text-xs font-bold text-center text-muted-foreground">{p.sku}</p>
                        </div>
                      </div>
                    ) : (
                      <div className="h-10 w-10 bg-muted rounded flex items-center justify-center text-[10px] text-muted-foreground border border-dashed">No Img</div>
                    )}
                  </TableCell>
                  <TableCell className="font-medium" onClick={() => handleRowClick(p.id)}>{p.sku}</TableCell>
                  <TableCell onClick={() => handleRowClick(p.id)}>{p.name}</TableCell>
                  <TableCell onClick={() => handleRowClick(p.id)}>{p.rawmaterial_type || "—"}</TableCell>
                  <TableCell onClick={() => handleRowClick(p.id)}>{p.rawmaterial_size || "—"}</TableCell>
                  <TableCell onClick={() => handleRowClick(p.id)}>{p.color || "—"}</TableCell>
                  <TableCell onClick={() => handleRowClick(p.id)}>{p.unit_of_measure}</TableCell>
                  <TableCell className="text-right font-bold" onClick={() => handleRowClick(p.id)}>
                    <span className={p.available_stock <= 5 ? "text-red-500" : "text-green-600"}>
                      {p.available_stock ?? 0}
                    </span>
                  </TableCell>
                  <TableCell className="text-right" onClick={() => handleRowClick(p.id)}>₹{p.cop}</TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-lg scrollbar-hide overflow-y-auto max-h-[90vh]">
          <DialogHeader>
            <DialogTitle>Create New Raw Material</DialogTitle>
          </DialogHeader>
          <div className="grid gap-6 py-4">
            
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label className="text-xs font-semibold uppercase text-muted-foreground">SKU Prefix</Label>
                <Input
                  placeholder="e.g. FAB"
                  value={form.sku}
                  onChange={(e) => setForm({ ...form, sku: e.target.value.toUpperCase() })}
                />
              </div>
              <div className="space-y-2">
                <Label className="text-xs font-semibold uppercase text-muted-foreground">UOM</Label>
                <Select
                  value={form.unit_of_measure}
                  onValueChange={(v) => setForm({ ...form, unit_of_measure: v })}
                >
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {["Grms", "kg", "Mtr", "Nos", "PCS", "Set"].map((u) => (
                      <SelectItem key={u} value={u}>{u}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label className="text-xs font-semibold uppercase text-muted-foreground">Material Type</Label>
                <Input
                  placeholder="e.g. Cotton"
                  value={form.rawmaterial_type}
                  onChange={(e) => setForm({ ...form, rawmaterial_type: e.target.value.toUpperCase() })}
                />
              </div>
              <div className="space-y-2">
                <Label className="text-xs font-semibold uppercase text-muted-foreground">Material Size</Label>
                <Input
                  placeholder="e.g. 40INCH"
                  value={form.rawmaterial_size}
                  onChange={(e) => setForm({ ...form, rawmaterial_size: e.target.value })}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label className="text-xs font-semibold uppercase text-muted-foreground">Color</Label>
                <Input
                  placeholder="e.g. RED"
                  value={form.color}
                  onChange={(e) => setForm({ ...form, color: e.target.value.toUpperCase() })}
                />
              </div>
              <div className="space-y-2">
                <Label className="text-xs font-semibold uppercase text-muted-foreground">Cost Price (COP)</Label>
                <Input
                  type="number"
                  value={form.cop}
                  onChange={(e) => setForm({ ...form, cop: Number(e.target.value) })}
                />
              </div>
            </div>

            {/* Editable Name Field */}
            <div className="space-y-2 bg-blue-50/30 p-3 rounded-md border border-blue-100">
              <Label className="text-xs font-bold uppercase text-blue-600">Product Name (Editable)</Label>
              <Input
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="bg-white font-medium border-blue-200 focus-visible:ring-blue-400"
                placeholder="Final Product Name"
              />
              <p className="text-[10px] text-blue-500">Note: You can manually modify the auto-generated name above.</p>
            </div>

            {/* Image Preview Grid */}
            <div className="space-y-3">
              <Label className="text-xs font-semibold uppercase text-muted-foreground">Images</Label>
              <div className="grid grid-cols-4 gap-3">
                {previews.map((s, i) => (
                  <div key={i} className="group relative aspect-square rounded-md overflow-hidden border bg-muted shadow-sm">
                    <img src={s} className="h-full w-full object-cover" />
                    <button 
                      onClick={() => removeImage(i)}
                      className="absolute top-1 right-1 bg-red-500/90 text-white p-1 rounded-full opacity-0 group-hover:opacity-100 transition-opacity shadow-sm"
                    >
                      <X size={12} />
                    </button>
                  </div>
                ))}
                <label className="aspect-square border-2 border-dashed rounded-md flex flex-col items-center justify-center cursor-pointer hover:bg-muted/50 transition-colors border-muted-foreground/20 text-muted-foreground">
                  <ImagePlus size={20} />
                  <span className="text-[10px] mt-1">Add Photo</span>
                  <input type="file" multiple hidden onChange={handleImageChange} />
                </label>
              </div>
            </div>

          </div>
          <DialogFooter>
            <Button onClick={handleSave} disabled={isSubmitting} className="w-full h-11">
              {isSubmitting ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Creating...
                </>
              ) : "Create Raw Material"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}