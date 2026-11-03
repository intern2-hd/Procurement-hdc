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



type BlinkitPrintLabelDialogProps = {
  open: boolean;
  onClose: (v: boolean) => void;
  items: any[];
  allSkus: Product[];
};

export default function BlinkitPrintLabelDialog({
  open,
  onClose,
  items,
  allSkus,
}: BlinkitPrintLabelDialogProps) {
  const [rows, setRows] = useState<any[]>([]);
  const [skipped, setSkipped] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [productMap, setProductMap] = useState<Record<string, any>>({});
  const [barcodeMap, setBarcodeMap] = useState<Record<string, any>>({});
  const [categoryMap, setCategoryMap] = useState<Record<number, string>>({});
  const [isPrinting, setIsPrinting] = useState(false);

  const [showPrintDialog, setShowPrintDialog] = useState(false);


  // -------------------------------------------------------------
  // Load categories + products when dialog opens
  // -------------------------------------------------------------
  useEffect(() => {
    if (open) {
      loadCategories();
      loadProducts();
    }
  }, [open]);

  // reload row mapping once categories finish loading
  useEffect(() => {
    if (
      open &&
      (Object.keys(productMap).length > 0 || Object.keys(barcodeMap).length > 0) &&
      Object.keys(categoryMap).length > 0
    ) {
      processRows(items, productMap, categoryMap, barcodeMap);
    }
  }, [categoryMap, productMap, barcodeMap]);

  // -------------------------------------------------------------
  // Load category map
  // -------------------------------------------------------------
  const loadCategories = async () => {
    try {
      const cats = await ProductCategoriesService.getProductCategories();
      const cmap: Record<number, string> = {};
      cats.forEach((c: any) => (cmap[c.id] = c.code));
      setCategoryMap(cmap);
    } catch (err) {
      console.error("Category load error", err);
      toast.error("Failed loading categories");
    }
  };

  // -------------------------------------------------------------
  // Load products + build productMap (blinkit_item_code → product)
  // -------------------------------------------------------------
  const loadProducts = () => {
    setIsLoading(true);
    setSkipped([]);

    try {
      const pmap: Record<string, any> = {};
      const bmap: Record<string, any> = {};
      allSkus.forEach((p: any) => {
        if (p.blinkit_item_code) {
          pmap[String(p.blinkit_item_code).trim()] = p;
        }
        if (p.barcode) {
          bmap[String(p.barcode).trim()] = p;
        }
      });

      setProductMap(pmap);
      setBarcodeMap(bmap);
    } catch (err) {
      console.error("Blinkit dialog load error:", err);
      toast.error("Failed loading product data");
    } finally {
      setIsLoading(false);
    }
  };

  // -------------------------------------------------------------
  // Map blinkit rows → valid rows with category lookup
  // -------------------------------------------------------------
  const processRows = (
    blinkitRows: any[],
    pmap: Record<string, any>,
    cmap: Record<number, string>,
    bmap: Record<string, any> = barcodeMap
  ) => {
    const valid: any[] = [];
    const skippedRows: any[] = [];

    blinkitRows.forEach((item) => {
      const itemCode = String(item.item_code || "").trim();
      const barcode = item.barcode ? String(item.barcode).trim() : "";
      const product = (barcode && bmap[barcode]) || pmap[itemCode];

      if (!product) {
        skippedRows.push({
          itemCode: item.item_code,
          reason: "No matching product barcode or blinkit_item_code",
        });
        return;
      }

      const catId = Number(product.category);
const categoryName = cmap[catId] ?? "";

const originalQty = Number(item.qty) || 0; // Fallback to 0 if null/undefined
const Incremental_qty = originalQty + 5;

valid.push({
  sku: product.sku,
  itemCode: item.item_code,
  productName: item.product_description ?? product.name,
  price: item.mrp ?? product.mrp,
  qty: Incremental_qty,
  barcode: item.barcode ?? product.barcode,
  barcodetype: "general",
  category: categoryName,
});

    });

    

    setRows(valid);
    setSkipped(skippedRows);
  };

  // allow user to override category text
  const updateCategory = (i: number, value: string) => {
    setRows((old) => {
      const copy = [...old];
      copy[i].category = value;
      return copy;
    });
  };

  // -------------------------------------------------------------
  // Generate Label PDF
  // -------------------------------------------------------------
  const handleGenerateLabel = async () => {
    if (isPrinting) return;
    if (!rows.length) {
      toast.error("No rows available to print");
      return;
    }

    setIsPrinting(true);

    try {
      const response = await PrintLabelService.generateLabel({
        sku: rows.map((r) => r.sku),
        price: rows.map((r) => r.price),
        productName: rows.map((r) => r.productName),
        barcode: rows.map((r) => r.barcode),
        category: rows.map((r) => r.category),
        barcodetype: rows.map((r) => r.barcodetype),
        quantity: rows.map((r) => r.qty),
      });

      PrintLabelService.openPdf(response);
      onClose(false);
    } catch (e) {
      console.error("Print error:", e);
      toast.error("Failed to generate PDF");
    } finally {
      setIsPrinting(false);
    }
  };


  const handleGenerateBlinkitFinalLabel =
  async () => {
    if (isPrinting) return;

    if (!rows.length) {
      toast.error(
        "No rows available to print"
      );
      return;
    }

    setIsPrinting(true);

    try {
      const response =
        await PrintLabelService.generateLabel({
          sku: rows.map((r) => r.sku),

          price: rows.map((r) => r.price),

          quantity: rows.map(
            (r) => r.qty
          ),

          productName: rows.map(
            (r) => r.productName
          ),

          // IMPORTANT
          swiggy_item_code: rows.map(
            (r) => r.itemCode
          ),

          barcode: rows.map(
            (r) => r.barcode
          ),

          category: rows.map(
            (r) => r.category
          ),

          // NEW TYPE
          barcodetype: rows.map(
            () => "blinkit_final_label"
          ),
        });

      PrintLabelService.openPdf(
        response
      );
    } catch (e) {
      console.error(e);

      toast.error(
        "Failed to generate Blinkit labels"
      );
    } finally {
      setIsPrinting(false);
    }
  };

  // -------------------------------------------------------------
  // UI
  // -------------------------------------------------------------
  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-5xl">
        <DialogHeader>
          <DialogTitle>Blinkit — Print Labels</DialogTitle>
          <DialogDescription>
            Auto-mapped Blinkit Excel items → Product master
          </DialogDescription>
        </DialogHeader>

        <div className="py-4 space-y-4">
          {/* Skipped items */}
          {skipped.length > 0 && (
            <div className="p-3 rounded border border-red-400 bg-red-50 text-red-700">
              <p className="font-semibold">Skipped Items:</p>
              {skipped.map((s, i) => (
                <div key={i}>
                  Item Code <b>{s.itemCode}</b> — {s.reason}
                </div>
              ))}
            </div>
          )}

          {/* Loading */}
          {isLoading ? (
            <Table>
              <TableBody>
                {Array.from({ length: 4 }).map((_, i) => (
                  <TableRow key={i}>
                    <TableCell><Skeleton className="h-5 w-20" /></TableCell>
                    <TableCell><Skeleton className="h-5 w-16" /></TableCell>
                    <TableCell><Skeleton className="h-5 w-40" /></TableCell>
                    <TableCell><Skeleton className="h-5 w-16" /></TableCell>
                    <TableCell><Skeleton className="h-5 w-16" /></TableCell>
                    <TableCell><Skeleton className="h-5 w-28" /></TableCell>
                    <TableCell><Skeleton className="h-5 w-8" /></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : rows.length > 0 ? (
            <div className="rounded border overflow-auto max-h-[400px]">
              <Table className="min-w-[1000px]">
                <TableHeader>
                  <TableRow>
                    <TableHead>SKU</TableHead>
                    <TableHead>Item Code</TableHead>
                    <TableHead>Product</TableHead>
                    <TableHead>Price</TableHead>
                    <TableHead>Category</TableHead>
                    <TableHead>Barcode</TableHead>
                    <TableHead>Qty</TableHead>
                  </TableRow>
                </TableHeader>

                <TableBody>
                  {rows.map((r, i) => (
                    <TableRow key={i}>
                      <TableCell>{r.sku}</TableCell>
                      <TableCell>{r.itemCode}</TableCell>
                      <TableCell>{r.productName}</TableCell>
                      <TableCell>{r.price}</TableCell>
                      <TableCell>
                        <Input
                          value={r.category}
                          onChange={(e) => updateCategory(i, e.target.value)}
                        />
                      </TableCell>
                      <TableCell>{r.barcode}</TableCell>
                      <TableCell>{r.qty}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          ) : (
            <p className="text-sm text-gray-500">No valid items found.</p>
          )}
        </div>

       <DialogFooter className="gap-2">
  {/* General Labels */}
  <Button
    variant="outline"
    disabled={rows.length === 0 || isPrinting}
    onClick={handleGenerateLabel}
  >
    {isPrinting
      ? "Generating..."
      : "Print Labels"}
  </Button>

  {/* Blinkit Final Label */}
  <Button
    disabled={rows.length === 0 || isPrinting}
    onClick={handleGenerateBlinkitFinalLabel}
  >
    {isPrinting
      ? "Generating..."
      : "Blinkit Final Label"}
  </Button>
</DialogFooter>
      </DialogContent>
      
    </Dialog>

    

    
  );
}
