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
  const [nextSeq, setNextSeq] = useState("");
  const [loading, setLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [open, setOpen] = useState(false);

  // Form State
  const [form, setForm] = useState({
    sku: "",
    name: "",
    color: "",
    unit_of_measure: "PCS",
    cop: 0,
  });

  const [selectedImages, setSelectedImages] = useState<File[]>([]);
  const [previews, setPreviews] = useState<string[]>([]);

  // 1. THIS IS THE CRITICAL FIX: Trigger the load
  const loadData = async () => {
    if (!categoryId || isNaN(Number(categoryId)) || Number(categoryId) <= 0) {
      return;
    }
    setLoading(true);
    try {
      const res = await ProductsService.getRawMaterialsByCategory(
        Number(categoryId),
      );
      setProducts(res.products || []);
      setNextSeq(res.next_sequence || "001");
    } catch (err) {
      console.error(err);
      toast.error("Failed to load raw materials");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [categoryId]); // Runs whenever the categoryId in the URL changes

  // 2. Navigation handler
  const handleRowClick = (id: number) => {
    router.push(`/product-master/products/${id}`);
  };

  // Image handlers
  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      const files = Array.from(e.target.files);
      setSelectedImages((prev) => [...prev, ...files]);
      setPreviews((prev) => [...prev, ...files.map((f) => URL.createObjectURL(f))]);
    }
  };

  const handleSave = async () => {
    if (!form.sku) return toast.error("SKU is required");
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
      setForm({ sku: "", name: "", color: "", unit_of_measure: "PCS", cop: 0 });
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
          <p className="text-sm text-muted-foreground">Next Seq: {nextSeq}</p>
        </div>
        <Button onClick={() => setOpen(true)}>Create Raw Material</Button>
      </div>

      <div className="rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-[80px]">Image</TableHead>
              <TableHead>SKU</TableHead>
              <TableHead>Name</TableHead>
              <TableHead>Color</TableHead>
              <TableHead>UOM</TableHead>
              <TableHead className="text-right">Stock</TableHead>
              <TableHead className="text-right">COP</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={7} className="text-center">
                  Loading...
                </TableCell>
              </TableRow>
            ) : (
              products.map((p) => (
                <TableRow
                  key={p.id}
                  // Removed 'group' from here so the whole row doesn't trigger the image
                  className="hover:bg-muted/50 cursor-pointer transition-colors"
                >
                  {/* 1. Added 'group' specifically to this TableCell */}
                  <TableCell
                    className="relative group w-[80px]"
                    onClick={(e) => e.stopPropagation()} // Optional: prevents row click if just clicking the image
                  >
                    {p.image_url ? (
                      <div className="relative cursor-zoom-in">
                        {/* Small Thumbnail */}
                        <img
                          src={p.image_url.split(",")[0]}
                          className="h-10 w-10 rounded object-cover border transition-transform duration-200 group-hover:scale-110"
                        />

                        {/* BIG IMAGE ON HOVER - Only triggers when mouse is over THIS cell */}
                        <div className="fixed z-[100] hidden group-hover:block left-28 top-1/2 bg-white p-2 border shadow-2xl rounded-xl pointer-events-none -translate-y-1/2">
                          <div className="flex flex-col items-center">
                            <img
                              src={p.image_url.split(",")[0]}
                              className="max-w-[300px] max-h-[300px] rounded-lg object-contain"
                            />
                            <p className="mt-2 text-xs font-bold text-muted-foreground">
                              {p.sku}
                            </p>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="h-10 w-10 bg-muted rounded flex items-center justify-center text-[10px]">
                        No Img
                      </div>
                    )}
                  </TableCell>

                  {/* 2. Moved the row navigation click to the actual data cells */}
                  <TableCell
                    className="font-medium"
                    onClick={() => handleRowClick(p.id)}
                  >
                    {p.sku}
                  </TableCell>
                  <TableCell onClick={() => handleRowClick(p.id)}>
                    {p.name}
                  </TableCell>
                  <TableCell onClick={() => handleRowClick(p.id)}>
                    {p.color || "—"}
                  </TableCell>
                  <TableCell onClick={() => handleRowClick(p.id)}>
                    {p.unit_of_measure}
                  </TableCell>
                  <TableCell
                    className="text-right font-bold"
                    onClick={() => handleRowClick(p.id)}
                  >
                    <span
                      className={
                        p.available_stock <= 5 ? "text-red-500" : "text-green-600"
                      }
                    >
                      {p.available_stock ?? 0}
                    </span>
                  </TableCell>
                  <TableCell
                    className="text-right"
                    onClick={() => handleRowClick(p.id)}
                  >
                    ₹{p.cop}
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Manual Create Raw Material</DialogTitle>
          </DialogHeader>
          <div className="grid gap-4 py-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>SKU</Label>
                <Input
                  value={form.sku}
                  onChange={(e) =>
                    setForm({ ...form, sku: e.target.value.toUpperCase() })
                  }
                />
              </div>
              <div className="space-y-2">
                <Label>Name</Label>
                <Input
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Color</Label>
                <Input
                  value={form.color}
                  onChange={(e) => setForm({ ...form, color: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <Label>UOM</Label>
                <Select
                  value={form.unit_of_measure}
                  onValueChange={(v) => setForm({ ...form, unit_of_measure: v })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {["Grms", "kg", "Mtr", "Nos", "PCS", "Set"].map((u) => (
                      <SelectItem key={u} value={u}>
                        {u}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-2">
              <Label>COP</Label>
              <Input
                type="number"
                value={form.cop}
                onChange={(e) => setForm({ ...form, cop: Number(e.target.value) })}
              />
            </div>
            <div className="space-y-2">
              <Label>Images</Label>
              <div className="flex gap-2 flex-wrap">
                {previews.map((s, i) => (
                  <img
                    key={i}
                    src={s}
                    className="h-16 w-16 object-cover rounded border"
                  />
                ))}
                <label className="h-16 w-16 border-2 border-dashed rounded flex items-center justify-center cursor-pointer">
                  <ImagePlus size={20} />
                  <input type="file" multiple hidden onChange={handleImageChange} />
                </label>
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button onClick={handleSave} disabled={isSubmitting}>
              {isSubmitting ? "Saving..." : "Create"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
