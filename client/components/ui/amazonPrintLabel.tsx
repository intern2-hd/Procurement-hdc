"use client";

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";

import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "@/components/ui/table";

import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

import { useEffect, useState } from "react";
import { Product, ProductCategoriesService } from "@/middleware";
import { PrintLabelService } from "@/middleware/services/product-master/PrintLabelService";
import { toast } from "sonner";

type AmazonPrintLabelDialogProps = {
  open: boolean;
  onClose: (v: boolean) => void;
  items: any[];
  ticketId: number;
  allSkus: Product[];
};

type BarcodeMode = "amazon" | "general";

export default function AmazonPrintLabelDialog({
  open,
  onClose,
  items,
  allSkus,
}: AmazonPrintLabelDialogProps) {
  const [barcodeMode, setBarcodeMode] = useState<BarcodeMode | null>(null);
  const [rows, setRows] = useState<any[]>([]);
  const [skipped, setSkipped] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [categoryMap, setCategoryMap] = useState<Record<number, string>>({});
  const [productMap, setProductMap] = useState<Record<string, Product>>({});
  const [isPrinting, setIsPrinting] = useState(false);

  // -------------------------------------------------------------
  // Load categories + products
  // -------------------------------------------------------------
  useEffect(() => {
    if (open) {
      setBarcodeMode(null);
      setRows([]);
      setSkipped([]);
      loadCategories();
      buildProductMap();
    }
  }, [open]);

  useEffect(() => {
    if (
      open &&
      barcodeMode &&
      Object.keys(productMap).length &&
      Object.keys(categoryMap).length
    ) {
      processRows(items);
    }
  }, [barcodeMode, productMap, categoryMap]);


  const formatProductDescription = (desc?: string) => {
  if (!desc) return "";

  // Normalize spaces & remove line breaks
  const cleaned = desc.replace(/\s+/g, " ").trim();

  // Ensure it starts with Hair Drama Co.
  const base = "Hair Drama Co.";

  // Remove base text from description
  const remaining = cleaned.replace(/^Hair Drama Co\.?/i, "").trim();

  const words = remaining.split(" ").filter(Boolean);

  const firstTwo = words.slice(0, 2);
  const lastThree = words.slice(-5);

  return [base, ...firstTwo, ...lastThree].join(" ");
};


  // -------------------------------------------------------------
  // Category map
  // -------------------------------------------------------------
  const loadCategories = async () => {
    try {
      const cats = await ProductCategoriesService.getProductCategories();
      const cmap: Record<number, string> = {};
      cats.forEach((c: any) => (cmap[c.id] = c.code));
      setCategoryMap(cmap);
    } catch {
      toast.error("Failed loading categories");
    }
  };

  // -------------------------------------------------------------
  // Product map (sku → product)
  // -------------------------------------------------------------
  const buildProductMap = () => {
    setIsLoading(true);
    const pmap: Record<string, Product> = {};
    allSkus.forEach((p) => {
      if (p.sku) {
        pmap[p.sku.trim()] = p;
      }
    });
    setProductMap(pmap);
    setIsLoading(false);
  };

  // -------------------------------------------------------------
  // Process rows based on barcode mode
  // -------------------------------------------------------------
  const processRows = (amazonRows: any[]) => {
  const valid: any[] = [];
  const skippedRows: any[] = [];

  amazonRows.forEach((item) => {
    const sku = String(item.sku || "").trim();
    if (!sku) {
      skippedRows.push({ sku: "-", reason: "Missing SKU" });
      return;
    }

    const product = productMap[sku];

    // ❌ If GENERAL barcode selected and barcode missing
    if (barcodeMode === "general" && !product?.barcode) {
      skippedRows.push({
        sku,
        reason: "Product barcode not found",
      });
      return;
    }

    valid.push({
      sku,
      fnsku: item.fnsku,
      barcode: product?.barcode, // ✅ DIRECT mapping
      unit_cost: item.unit_cost ?? 0,
      productName: formatProductDescription(
  item.product_description || product?.sku || sku
),

      qty: item.shipped_qty ?? 1,
      category:
        product && categoryMap[Number(product.category)]
          ? categoryMap[Number(product.category)]
          : "",
    });
  });

  setRows(valid);
  setSkipped(skippedRows);
};


  // -------------------------------------------------------------
  // Update helpers
  // -------------------------------------------------------------
  const updateCategory = (i: number, v: string) => {
    setRows((old) => {
      const copy = [...old];
      copy[i].category = v;
      return copy;
    });
  };

  // -------------------------------------------------------------
  // Generate labels
  // -------------------------------------------------------------
  const handleGenerateLabel = async () => {
    if (isPrinting || !rows.length) return;

    setIsPrinting(true);

    try {
      const payload = {
        sku: rows.map((r) => r.sku),
        price: rows.map((r) => barcodeMode === "general" ? r.unit_cost : 0),
        productName: rows.map((r) => r.productName),
        barcode: rows.map((r) =>
          barcodeMode === "amazon" ? r.fnsku : r.barcode
        ),
        barcodetype: rows.map(() => barcodeMode),
        category: rows.map((r) => r.category),
        quantity: rows.map((r) => r.qty),
      };

      const res = await PrintLabelService.generateLabel(payload);
      PrintLabelService.openPdf(res);
      onClose(false);
    } catch (e) {
      console.error(e);
      toast.error("Failed generating labels");
    } finally {
      setIsPrinting(false);
    }
  };


  

  // -------------------------------------------------------------
  // UI
  // -------------------------------------------------------------
  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-6xl">
        <DialogHeader>
          <DialogTitle>Amazon FBA — Print Labels</DialogTitle>
          <DialogDescription>
            Choose barcode type and verify details before printing
          </DialogDescription>
        </DialogHeader>

        {/* STEP 1: Barcode Selection */}
        {!barcodeMode && (
          <div className="flex flex-col items-center gap-4 py-12">
            <h3 className="text-lg font-semibold">
              Which barcode do you want to print?
            </h3>
            <div className="flex gap-4">
              <Button onClick={() => setBarcodeMode("amazon")}>
                Amazon (FNSKU)
              </Button>
              <Button variant="outline" onClick={() => setBarcodeMode("general")}>
                General (Product Barcode)
              </Button>
            </div>
          </div>
        )}

        {/* STEP 2: Table */}
        {barcodeMode && (
          <div className="py-4 space-y-4">
            {skipped.length > 0 && (
              <div className="p-3 rounded border border-red-400 bg-red-50 text-red-700">
                {skipped.map((s, i) => (
                  <div key={i}>
                    SKU <b>{s.sku}</b> — {s.reason}
                  </div>
                ))}
              </div>
            )}

            {isLoading ? (
              <Skeleton className="h-40 w-full" />
            ) : rows.length > 0 ? (
              <div className="rounded border overflow-auto max-h-[420px]">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>SKU</TableHead>
                      <TableHead>
                        {barcodeMode === "amazon" ? "FNSKU" : "Barcode"}
                      </TableHead>
                      <TableHead>Product</TableHead>
                      <TableHead>Qty</TableHead>
                      {barcodeMode === "general" && <TableHead>Unit Cost</TableHead>}

                      <TableHead>Category</TableHead>
                    </TableRow>
                  </TableHeader>

                  <TableBody>
                    {rows.map((r, i) => (
                      <TableRow key={i}>
                        <TableCell>{r.sku}</TableCell>
                        <TableCell>
                          {barcodeMode === "amazon"
                            ? r.fnsku
                            : r.barcode}
                        </TableCell>
                        <TableCell>{r.productName}</TableCell>
                        <TableCell>{r.qty}</TableCell>
                        {barcodeMode === "general" && (
  <TableCell>{r.unit_cost}</TableCell>
)}

                        <TableCell>
                          <Input
                            value={r.category}
                            onChange={(e) =>
                              updateCategory(i, e.target.value)
                            }
                          />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            ) : (
              <p className="text-sm text-gray-500">No valid items found</p>
            )}
          </div>
        )}

        {barcodeMode && (
          <DialogFooter>
            <Button
              disabled={!rows.length || isPrinting}
              onClick={handleGenerateLabel}
            >
              {isPrinting ? "Generating..." : "Print Labels"}
            </Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}
