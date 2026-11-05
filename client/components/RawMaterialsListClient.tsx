"use client";

import { useEffect, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { ProductsService, ProductsImageService } from "@/middleware";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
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
import { ImagePlus, Loader2, X, Printer, Download, FileUp } from "lucide-react";
import { PrintLabelDialog } from "./printLabelRawMaterial";
import { CachedImage } from "@/components/ui/cached-image";
import { Combobox } from "@/components/ui/combobox";
import { NpdTicketServices } from "@/middleware/services/project-house/NpdTicketServices";

export default function RawMaterialsListPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [categoryCode, setCategoryCode] = useState<string | null>(null);

  const [searchTerm, setSearchTerm] = useState("");

  // States for Table Selection
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [isPrintDialogOpen, setIsPrintDialogOpen] = useState(false);

  useEffect(() => {
    setCategoryId(searchParams.get("category_id"));
    setCategoryCode(searchParams.get("category_code"));
  }, [searchParams]);

  const [products, setProducts] = useState<any[]>([]);
  const [suggestedSeq, setSuggestedSeq] = useState("");
  const [loading, setLoading] = useState(true);

  const [isBulkUpdateOpen, setIsBulkUpdateOpen] = useState(false);
  const [uploadLoading, setUploadLoading] = useState(false);
  const [bulkFile, setBulkFile] = useState<File | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [open, setOpen] = useState(false);

  // 1. Full Form State with Shape, RM Bin and Costing Breakdown
  const [form, setForm] = useState({
    sku: "",
    name: "",
    barcode: "",
    color: "",
    unit_of_measure: "PCS",
    rawmaterial_type: "",
    rawmaterial_size: "",
    shape_design: "",
    rm_bin: "",
    rm_delhi_bin: "",
    npd_ticket_id: null as number | null,
    purchase_unit_rate: "" as string | number,
    purchase_gst_pct: 18,
    shipping_unit_rate: "" as string | number,
    shipping_gst_pct: 18,
    labor_unit_rate: "" as string | number,
    labor_gst_pct: 18,
    cop: 0,
    landing_price: 0,
  });

  const [npdTickets, setNpdTickets] = useState<{ id: number; project_name: string; status?: string }[]>([]);

  // Load Stage 1 Approved NPD Tickets when creation dialog opens
  useEffect(() => {
    if (open) {
      NpdTicketServices.getAllNpdTickets()
        .then((res: any) => {
          const list = res?.data || res || [];
          if (Array.isArray(list)) {
            const approved = list.filter(
              (t: any) =>
                t.status !== "Pending Approval" && t.status !== "Rejected"
            );
            setNpdTickets(approved);
          }
        })
        .catch((err) => {
          console.error("Failed to load NPD tickets:", err);
        });
    }
  }, [open]);

  // Live auto-calculation of COP and Landing Price from Costing breakdown
  useEffect(() => {
    const p = parseFloat(String(form.purchase_unit_rate)) || 0;
    const pGst = Number(form.purchase_gst_pct) || 0;
    const s = parseFloat(String(form.shipping_unit_rate)) || 0;
    const sGst = Number(form.shipping_gst_pct) || 0;
    const l = parseFloat(String(form.labor_unit_rate)) || 0;
    const lGst = Number(form.labor_gst_pct) || 0;

    const cop = Math.round((p + s + l) * 100) / 100;
    const gstTotal = (p * pGst) / 100 + (s * sGst) / 100 + (l * lGst) / 100;
    const landing = Math.round((cop + gstTotal) * 100) / 100;

    setForm((prev) => {
      if (prev.cop === cop && prev.landing_price === landing) return prev;
      return { ...prev, cop, landing_price: landing };
    });
  }, [
    form.purchase_unit_rate,
    form.purchase_gst_pct,
    form.shipping_unit_rate,
    form.shipping_gst_pct,
    form.labor_unit_rate,
    form.labor_gst_pct,
  ]);

  const [selectedImages, setSelectedImages] = useState<File[]>([]);
  const [previews, setPreviews] = useState<string[]>([]);

  // 2. Auto-Generating Name Logic (CATEGORY-COLOR-TYPE-SHAPE-SIZE-SEQ)
  useEffect(() => {
    const parts = [
      "RM",
      form.color,
      form.rawmaterial_type,
      form.shape_design,
      categoryCode,
      form.rawmaterial_size,
    ].filter((part) => part !== "" && part !== null && part !== undefined);

    setForm((prev) => ({
      ...prev,
      name: parts.join("-").toUpperCase(),
    }));
  }, [
    form.color,
    form.rawmaterial_type,
    form.shape_design,
    form.rawmaterial_size,
    suggestedSeq,
    categoryCode,
  ]);

  // Selection Logic
  const toggleSelectAll = () => {
    if (selectedIds.length === filteredProducts.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(filteredProducts.map((p) => p.id));
    }
  };

  const toggleSelectOne = (id: number) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id],
    );
  };

  const loadData = async () => {
    if (!categoryId || isNaN(Number(categoryId)) || Number(categoryId) <= 0) return;
    setLoading(true);
    try {
      const res = await ProductsService.getRawMaterialsByCategory(
        Number(categoryId),
      );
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

  const handleBulkUpdate = async () => {
    if (!bulkFile) return toast.error("Please select an Excel file");

    setUploadLoading(true);
    try {
      // 🚀 Call the service with the raw file
      const res = await ProductsService.putBulkBinUpdate(bulkFile);

      // 📊 Smart Feedback based on API response
      if (res.skipped_count > 0) {
        toast.warning(
          `Updated ${res.updated_count} items. ${res.skipped_count} SKUs were not found in the system.`,
          {
            description: `Missing: ${res.skipped_skus.slice(0, 3).join(", ")}${
              res.skipped_skus.length > 3 ? "..." : ""
            }`,
            duration: 6000,
          },
        );
      } else {
        toast.success(`Successfully updated all ${res.updated_count} bins!`);
      }

      setIsBulkUpdateOpen(false);
      setBulkFile(null);
      loadData(); // Refresh the list to show new bins
    } catch (err: any) {
      // Handle backend errors (like missing columns)
      const errorMessage = err.body?.message || err.message || "Bulk update failed";
      toast.error(errorMessage);
    } finally {
      setUploadLoading(false);
    }
  };

  const handleRowClick = (id: number) =>
    router.push(`/product-master/products/${id}`);

  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      const files = Array.from(e.target.files);
      setSelectedImages((prev) => [...prev, ...files]);
      const newPreviews = files.map((f) => URL.createObjectURL(f));
      setPreviews((prev) => [...prev, ...newPreviews]);
      e.target.value = "";
    }
  };

  const removeImage = (index: number) => {
    setSelectedImages((prev) => prev.filter((_, i) => i !== index));
    setPreviews((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSave = async () => {
    if (!form.sku) return toast.error("SKU is required");
    if (!form.name) return toast.error("Product Name is required");
    if (!form.purchase_unit_rate || Number(form.purchase_unit_rate) <= 0) {
      return toast.error("Unit Rate is required and must be greater than 0");
    }

    setIsSubmitting(true);
    try {
      const p = parseFloat(String(form.purchase_unit_rate)) || 0;
      const pGst = Number(form.purchase_gst_pct) || 18;
      const s = parseFloat(String(form.shipping_unit_rate)) || 0;
      const sGst = Number(form.shipping_gst_pct) || 18;
      const l = parseFloat(String(form.labor_unit_rate)) || 0;
      const lGst = Number(form.labor_gst_pct) || 18;
      const cop = Math.round((p + s + l) * 100) / 100;
      const gstTotal = (p * pGst) / 100 + (s * sGst) / 100 + (l * lGst) / 100;
      const landing = Math.round((cop + gstTotal) * 100) / 100;

      const payload = {
        ...form,
        type: "raw_material",
        rm_category_id: categoryId ? Number(categoryId) : undefined,
        barcode: form.barcode || form.sku,
        purchase_unit_rate: p,
        purchase_gst_pct: pGst,
        shipping_unit_rate: s,
        shipping_gst_pct: sGst,
        labor_unit_rate: l,
        labor_gst_pct: lGst,
        cop: cop,
        landing_price: landing,
        npd_ticket_id: form.npd_ticket_id || undefined,
      };

      await ProductsService.postProductCreateFullTransaction(
        payload,
        [], // No BOM for raw materials via this form
        selectedImages,
      );

      toast.success("Created successfully");
      setForm({
        sku: "",
        name: "",
        barcode: "",
        color: "",
        unit_of_measure: "PCS",
        rawmaterial_type: "",
        rawmaterial_size: "",
        shape_design: "",
        rm_bin: "",
        rm_delhi_bin: "",
        npd_ticket_id: null,
        purchase_unit_rate: "",
        purchase_gst_pct: 18,
        shipping_unit_rate: "",
        shipping_gst_pct: 18,
        labor_unit_rate: "",
        labor_gst_pct: 18,
        cop: 0,
        landing_price: 0,
      });
      setPreviews([]);
      setSelectedImages([]);
      setOpen(false);
      loadData();
    } catch (err: any) {
      toast.error(
        err?.body?.data?.message ||
          err?.body?.message ||
          err?.message ||
          "Error saving",
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  // Place this right before your return statement
  const filteredProducts = products.filter((p) => {
    const searchLower = searchTerm.toLowerCase();
    return (
      p.sku?.toLowerCase().includes(searchLower) ||
      p.rm_bin?.toLowerCase().includes(searchLower) ||
      p.rm_delhi_bin?.toLowerCase().includes(searchLower) ||
      p.name?.toLowerCase().includes(searchLower)
    );
  });

  return (
    <div className="container py-8 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 min-h-screen transition-colors duration-300">
      {/* Header Section */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-6 gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            Raw Materials: {categoryCode}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 italic font-medium">
            Next Available Seq:{" "}
            <span className="text-primary font-mono">{suggestedSeq}</span>
          </p>
        </div>
        {/* SEARCH INPUT */}
        <div className="flex-1 max-w-sm mx-4">
          <Input
            placeholder="Search SKU or Bin (e.g. BIN005)..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="dark:bg-slate-900 border-slate-200 dark:border-slate-800"
          />
        </div>
        <div className="flex gap-2 flex-wrap">
          <Button
            variant="outline"
            className="border-slate-200 dark:border-slate-800"
            onClick={() => setIsBulkUpdateOpen(true)}
          >
            <FileUp className="mr-2 h-4 w-4" /> Bulk Bin Update
          </Button>

          {selectedIds.length > 0 && (
            <Button
              variant="outline"
              className="text-orange-600 border-orange-200 dark:border-orange-900/50 dark:bg-orange-950/20 hover:bg-orange-50 dark:hover:bg-orange-950/40"
              onClick={() => setIsPrintDialogOpen(true)} // Open the separate dialog
            >
              <Printer className="mr-2 h-4 w-4" /> Print Labels (
              {selectedIds.length})
            </Button>
          )}
          <Button onClick={() => setOpen(true)}>Create Raw Material</Button>
        </div>
      </div>

      {/* Table Section */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden bg-white dark:bg-slate-900">
        <Table>
          <TableHeader className="bg-slate-50 dark:bg-slate-800/50">
            <TableRow className="hover:bg-transparent border-slate-200 dark:border-slate-800">
              <TableHead className="w-[40px]">
                <Checkbox
                  checked={
                    selectedIds.length === products.length && products.length > 0
                  }
                  onCheckedChange={toggleSelectAll}
                  className="dark:border-slate-700"
                />
              </TableHead>
              <TableHead className="w-[80px]">Image</TableHead>
              <TableHead className="min-w-[120px]">SKU / Barcode</TableHead>
              <TableHead className="min-w-[180px]">Product Name</TableHead>
              <TableHead>Type</TableHead>
              <TableHead>Shape</TableHead>
              <TableHead>Size</TableHead>
              <TableHead>Bin</TableHead>
              <TableHead>Delhi Bin</TableHead>
              <TableHead className="text-right">Stock</TableHead>
              <TableHead className="text-right">COP</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={10} className="text-center py-20">
                  <div className="flex flex-col items-center gap-2">
                    <Loader2 className="animate-spin h-8 w-8 text-primary" />
                    <span className="text-slate-500 dark:text-slate-400 font-medium">
                      Loading materials inventory...
                    </span>
                  </div>
                </TableCell>
              </TableRow>
            ) : filteredProducts.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={10}
                  className="text-center py-20 text-slate-500 dark:text-slate-400"
                >
                  No materials found in this category.
                </TableCell>
              </TableRow>
            ) : products.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={9}
                  className="text-center py-10 text-muted-foreground"
                >
                  No products found for this category.
                </TableCell>
              </TableRow>
            ) : (
              filteredProducts.map((p) => (
                <TableRow
                  key={p.id}
                  className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 cursor-pointer transition-colors border-slate-200 dark:border-slate-800"
                >
                  <TableCell onClick={(e) => e.stopPropagation()}>
                    <Checkbox
                      checked={selectedIds.includes(p.id)}
                      onCheckedChange={() => toggleSelectOne(p.id)}
                      className="dark:border-slate-700"
                    />
                  </TableCell>
                  <TableCell onClick={() => handleRowClick(p.id)}>
                    <CachedImage
                      src={p.image_url?.split(",")[0]}
                      alt={p.sku}
                      className="h-10 w-10 rounded-lg object-cover border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800"
                      skeletonClassName="h-10 w-10 rounded-lg"
                    />
                  </TableCell>
                  <TableCell onClick={() => handleRowClick(p.id)}>
                    <div className="font-bold text-sm tracking-tight">{p.sku}</div>
                    <div className="text-[9px] text-slate-400 dark:text-slate-500 font-mono">
                      {p.barcode}
                    </div>
                  </TableCell>
                  <TableCell
                    onClick={() => handleRowClick(p.id)}
                    className="max-w-[200px] font-medium text-slate-700 dark:text-slate-300"
                  >
                    {p.name}
                  </TableCell>
                  <TableCell
                    onClick={() => handleRowClick(p.id)}
                    className="text-xs uppercase text-slate-500 dark:text-slate-400 font-medium"
                  >
                    {p.rawmaterial_type || "—"}
                  </TableCell>
                  <TableCell
                    onClick={() => handleRowClick(p.id)}
                    className="text-xs text-slate-500 dark:text-slate-400"
                  >
                    {p.shape_design || "—"}
                  </TableCell>
                  <TableCell
                    onClick={() => handleRowClick(p.id)}
                    className="text-xs text-slate-500 dark:text-slate-400"
                  >
                    {p.rawmaterial_size || "—"}
                  </TableCell>
                  <TableCell onClick={() => handleRowClick(p.id)}>
                    <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-blue-50 dark:bg-blue-900/20 text-blue-600 dark:text-blue-400 border border-blue-100 dark:border-blue-800/50">
                      {p.rm_bin || "—"}
                    </span>
                  </TableCell>
                  <TableCell onClick={() => handleRowClick(p.id)}>
                    <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-900/20 text-emerald-600 dark:text-emerald-400 border border-emerald-100 dark:border-emerald-800/50">
                      {p.rm_delhi_bin || "—"}
                    </span>
                  </TableCell>
                  <TableCell
                    className="text-right font-bold"
                    onClick={() => handleRowClick(p.id)}
                  >
                    <span
                      className={
                        p.available_stock <= 5
                          ? "text-rose-500"
                          : "text-emerald-600 dark:text-emerald-500"
                      }
                    >
                      {p.available_stock ?? 0}
                    </span>
                  </TableCell>
                  <TableCell
                    className="text-right font-semibold text-slate-700 dark:text-slate-200"
                    onClick={() => handleRowClick(p.id)}
                  >
                    ₹{p.cop?.toLocaleString()}
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      <Dialog open={isBulkUpdateOpen} onOpenChange={setIsBulkUpdateOpen}>
        <DialogContent className="max-w-md dark:bg-slate-900 dark:border-slate-800">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FileUp className="h-5 w-5 text-primary" /> Bulk Bin Update
            </DialogTitle>
          </DialogHeader>
          <div className="py-6 space-y-4">
            <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-800 border-2 border-dashed border-slate-200 dark:border-slate-700 flex flex-col items-center justify-center gap-3">
              <Input
                type="file"
                accept=".xlsx, .xls, .csv"
                className="cursor-pointer"
                onChange={(e) => setBulkFile(e.target.files?.[0] || null)}
              />
              <p className="text-[10px] text-slate-400 text-center uppercase font-bold tracking-widest">
                Upload excel with columns: [sku, bin, delhi_bin]
              </p>
              <p className="text-[10px] text-slate-400 text-center uppercase font-bold tracking-widest">
                Note: SKUs not found in the system will be skipped and reported in
                the response.
                <br />
                Note: Ensure skus are written in capitals in the excel for accurate
                matching.
              </p>
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setIsBulkUpdateOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={handleBulkUpdate}
              disabled={uploadLoading || !bulkFile}
            >
              {uploadLoading ? (
                <Loader2 className="animate-spin h-4 w-4 mr-2" />
              ) : (
                "Update All Bins"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Creation Dialog */}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-xl dark:bg-slate-900 dark:border-slate-800 overflow-y-auto max-h-[90vh]">
          <DialogHeader className="border-b dark:border-slate-800 pb-4">
            <DialogTitle className="flex justify-between items-center dark:text-slate-100">
              <span>New Raw Material</span>
              <span className="text-[10px] bg-slate-100 dark:bg-slate-800 px-2 py-1 rounded text-slate-500 dark:text-slate-400 font-mono uppercase tracking-widest">
                Seq ID: {suggestedSeq}
              </span>
            </DialogTitle>
          </DialogHeader>

          <div className="grid gap-5 py-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">
                  SKU Prefix (Required)
                </Label>
                <Input
                  value={form.sku}
                  onChange={(e) =>
                    setForm({ ...form, sku: e.target.value.toUpperCase() })
                  }
                  placeholder="e.g. RM-METAL"
                  className="dark:bg-slate-800 dark:border-slate-700 font-mono"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label className="text-[10px] font-bold uppercase text-blue-600 dark:text-blue-400">
                    NPD Ticket (Optional)
                  </Label>
                  {form.npd_ticket_id && (
                    <button
                      type="button"
                      onClick={() =>
                        setForm((prev) => ({ ...prev, npd_ticket_id: null }))
                      }
                      className="text-[10px] text-destructive hover:underline font-medium"
                    >
                      Clear
                    </button>
                  )}
                </div>
                <Combobox
                  options={npdTickets.map((t) => ({
                    value: String(t.id),
                    label: `#${t.id} - ${t.project_name}`,
                  }))}
                  value={form.npd_ticket_id ? String(form.npd_ticket_id) : ""}
                  onChange={(val) =>
                    setForm((prev) => ({
                      ...prev,
                      npd_ticket_id: val ? Number(val) : null,
                    }))
                  }
                  placeholder="Select Stage 1 Approved Ticket..."
                  widthClass="w-full"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-4 border-t dark:border-slate-800 pt-5">
              <div className="space-y-1.5">
                <Label className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">
                  Color
                </Label>
                <Input
                  placeholder="RED"
                  value={form.color}
                  onChange={(e) =>
                    setForm({ ...form, color: e.target.value.toUpperCase() })
                  }
                  className="dark:bg-slate-800 dark:border-slate-700"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">
                  Type
                </Label>
                <Input
                  placeholder="METAL"
                  value={form.rawmaterial_type}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      rawmaterial_type: e.target.value.toUpperCase(),
                    })
                  }
                  className="dark:bg-slate-800 dark:border-slate-700"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-[10px] font-bold uppercase text-blue-500 dark:text-blue-400">
                  Shape / Design
                </Label>
                <Input
                  placeholder="BOW"
                  value={form.shape_design}
                  onChange={(e) =>
                    setForm({ ...form, shape_design: e.target.value.toUpperCase() })
                  }
                  className="dark:bg-slate-800 dark:border-slate-700"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <Label className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">
                  Material Size
                </Label>
                <Input
                  placeholder="2mm"
                  value={form.rawmaterial_size}
                  onChange={(e) =>
                    setForm({ ...form, rawmaterial_size: e.target.value })
                  }
                  className="dark:bg-slate-800 dark:border-slate-700"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-[10px] font-bold uppercase text-emerald-600 dark:text-emerald-400">
                  Main Bin Location
                </Label>
                <Input
                  placeholder="BIN-05"
                  value={form.rm_bin}
                  onChange={(e) =>
                    setForm({ ...form, rm_bin: e.target.value.toUpperCase() })
                  }
                  className="dark:bg-slate-800 dark:border-slate-700"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-[10px] font-bold uppercase text-emerald-600 dark:text-emerald-400">
                  Delhi Bin Location
                </Label>
                <Input
                  placeholder="DEL-BIN-01"
                  value={form.rm_delhi_bin}
                  onChange={(e) =>
                    setForm({ ...form, rm_delhi_bin: e.target.value.toUpperCase() })
                  }
                  className="dark:bg-slate-800 dark:border-slate-700"
                />
              </div>
            </div>

            <div className="space-y-2 bg-blue-50 dark:bg-blue-900/10 p-4 rounded-xl border border-blue-100 dark:border-blue-900/30">
              <Label className="text-[10px] font-bold uppercase text-blue-600 dark:text-blue-400">
                Generated Product Name
              </Label>
              <Input
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="bg-white dark:bg-slate-900 font-bold text-sm border-blue-200 dark:border-blue-800 focus-visible:ring-blue-400 shadow-sm"
              />
              <p className="text-[9px] text-blue-400 dark:text-blue-500 font-semibold italic">
                Formula: CATEGORY-COLOR-TYPE-SHAPE-SIZE-SEQ
              </p>
            </div>

            <div className="space-y-1.5 border-t dark:border-slate-800 pt-5">
              <Label className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">
                Unit of Measure
              </Label>
              <Select
                value={form.unit_of_measure}
                onValueChange={(v) => setForm({ ...form, unit_of_measure: v })}
              >
                <SelectTrigger className="h-9 dark:bg-slate-800 dark:border-slate-700">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="dark:bg-slate-900 dark:border-slate-800">
                  {["Grms", "kg", "Mtr", "Nos", "PCS", "Set"].map((u) => (
                    <SelectItem
                      key={u}
                      value={u}
                      className="dark:focus:bg-slate-800"
                    >
                      {u}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* ── COP & COSTING BREAKDOWN SECTION ── */}
            <div className="space-y-3.5 bg-slate-50/80 dark:bg-slate-800/40 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
              <div className="flex items-center justify-between">
                <div>
                  <Label className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                    Cost of Production (COP) Breakdown
                  </Label>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Unit rate is mandatory. Shipping and labour charges are optional.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* 1. Unit Rate & GST */}
                <div className="space-y-1">
                  <Label className="text-[10px] font-bold uppercase text-slate-600 dark:text-slate-300">
                    Unit Rate <span className="text-rose-500">*</span>
                  </Label>
                  <Input
                    type="number"
                    step="any"
                    placeholder="e.g. 50.00"
                    value={form.purchase_unit_rate}
                    onChange={(e) =>
                      setForm({ ...form, purchase_unit_rate: e.target.value })
                    }
                    className="h-9 dark:bg-slate-800 dark:border-slate-700"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[10px] font-bold uppercase text-slate-600 dark:text-slate-300">
                    Unit Rate GST %
                  </Label>
                  <Select
                    value={String(form.purchase_gst_pct)}
                    onValueChange={(v) =>
                      setForm({ ...form, purchase_gst_pct: Number(v) })
                    }
                  >
                    <SelectTrigger className="h-9 dark:bg-slate-800 dark:border-slate-700">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="dark:bg-slate-900 dark:border-slate-800">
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
                  <Label className="text-[10px] font-bold uppercase text-slate-600 dark:text-slate-300">
                    Shipping / Courier Charges (Per Unit)
                  </Label>
                  <Input
                    type="number"
                    step="any"
                    placeholder="0 (Optional)"
                    value={form.shipping_unit_rate}
                    onChange={(e) =>
                      setForm({ ...form, shipping_unit_rate: e.target.value })
                    }
                    className="h-9 dark:bg-slate-800 dark:border-slate-700"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[10px] font-bold uppercase text-slate-600 dark:text-slate-300">
                    Shipping GST %
                  </Label>
                  <Select
                    value={String(form.shipping_gst_pct)}
                    onValueChange={(v) =>
                      setForm({ ...form, shipping_gst_pct: Number(v) })
                    }
                  >
                    <SelectTrigger className="h-9 dark:bg-slate-800 dark:border-slate-700">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="dark:bg-slate-900 dark:border-slate-800">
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
                  <Label className="text-[10px] font-bold uppercase text-slate-600 dark:text-slate-300">
                    Labor Charges (Per Unit)
                  </Label>
                  <Input
                    type="number"
                    step="any"
                    placeholder="0 (Optional)"
                    value={form.labor_unit_rate}
                    onChange={(e) =>
                      setForm({ ...form, labor_unit_rate: e.target.value })
                    }
                    className="h-9 dark:bg-slate-800 dark:border-slate-700"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[10px] font-bold uppercase text-slate-600 dark:text-slate-300">
                    Labor GST %
                  </Label>
                  <Select
                    value={String(form.labor_gst_pct)}
                    onValueChange={(v) =>
                      setForm({ ...form, labor_gst_pct: Number(v) })
                    }
                  >
                    <SelectTrigger className="h-9 dark:bg-slate-800 dark:border-slate-700">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="dark:bg-slate-900 dark:border-slate-800">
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
                    ₹{form.cop.toFixed(2)}
                  </span>
                </div>
                <div className="bg-emerald-50 dark:bg-emerald-950/30 p-2.5 rounded-lg border border-emerald-200 dark:border-emerald-800/50">
                  <span className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-400 block uppercase">
                    Landing Price (Incl. GST)
                  </span>
                  <span className="text-base font-bold text-emerald-700 dark:text-emerald-300">
                    ₹{form.landing_price.toFixed(2)}
                  </span>
                </div>
              </div>
            </div>

            <div className="space-y-3 pt-2">
              <Label className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">
                Material Images
              </Label>
              <div className="flex gap-3 flex-wrap">
                {previews.map((s, i) => (
                  <div
                    key={i}
                    className="group relative h-20 w-20 border dark:border-slate-700 rounded-xl overflow-hidden bg-slate-100 dark:bg-slate-800 shadow-sm"
                  >
                    <img
                      src={s}
                      className="h-full w-full object-cover transition-transform group-hover:scale-110"
                    />
                    <button
                      onClick={() => removeImage(i)}
                      className="absolute top-1 right-1 bg-rose-500 text-white p-1 rounded-full opacity-0 group-hover:opacity-100 transition-opacity shadow-md"
                    >
                      <X size={10} />
                    </button>
                  </div>
                ))}
                <label className="h-20 w-20 border-2 border-dashed border-slate-200 dark:border-slate-700 rounded-xl flex flex-col items-center justify-center cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-400 dark:text-slate-500 transition-all hover:border-primary">
                  <ImagePlus size={20} />
                  <span className="text-[8px] mt-1 font-bold">UPLOAD</span>
                  <input type="file" multiple hidden onChange={handleImageChange} />
                </label>
              </div>
            </div>
          </div>

          <DialogFooter className="border-t dark:border-slate-800 pt-5">
            <Button
              onClick={handleSave}
              disabled={isSubmitting}
              className="w-full font-bold h-11"
            >
              {isSubmitting ? (
                <Loader2 className="animate-spin mr-2 h-4 w-4" />
              ) : (
                "Finalize Material Creation"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <PrintLabelDialog
        isOpen={isPrintDialogOpen}
        onClose={() => setIsPrintDialogOpen(false)}
        selectedProducts={filteredProducts.filter((p) =>
          selectedIds.includes(p.id),
        )}
      />

      {/* Label Print Dialog Component Placeholder */}
    </div>
  );
}
