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
import {
  Product,
  ProductCategoriesService,
  ProductsService,
} from "@/middleware";
import { PrintLabelService } from "@/middleware/services/product-master/PrintLabelService";
import { toast } from "sonner";

type BlinkitPrintLabelDialogProps = {
  open: boolean;
  onClose: (v: boolean) => void;
  items: any[];
  allSkus:Product[];
};

export default function BlinkitPrintLabelDialog({
  open,
  onClose,
  items,
  allSkus
}: BlinkitPrintLabelDialogProps) {
  const [rows, setRows] = useState<any[]>([]);
  const [skipped, setSkipped] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const [categoryMap, setCategoryMap] = useState<Record<number, string>>({});
  const [productMap, setProductMap] = useState<Record<string, any>>({});
  const [isPrinting, setIsPrinting] = useState(false);


  // ---------------------------------------------------------------------
  // Load products + categories + map Blinkit rows
  // ---------------------------------------------------------------------
  useEffect(() => {
    if (open) loadData();
  }, [open]);

  const loadData = async () => {
    setIsLoading(true);
    setSkipped([]);

    try {
     const pmap: Record<string, any> = {};

allSkus.forEach((p: any) => {
  if (p.blinkit_item_code) {
    pmap[String(p.blinkit_item_code).trim()] = p;
  }
});


      setProductMap(pmap);

      // categories
      const cats = await ProductCategoriesService.getProductCategories();
      const cmap: Record<number, string> = {};
      cats.forEach((c: any) => (cmap[c.id] = c.code));
      setCategoryMap(cmap);

      processRows(items, pmap, cmap);
    } catch (err) {
      console.error("Blinkit dialog load error:", err);
      toast.error("Failed loading product data");
    } finally {
      setIsLoading(false);
    }
  };

  // ---------------------------------------------------------------------
  // Map blinkit → product
  // ---------------------------------------------------------------------
  const processRows = (
    blinkitRows: any[],
    pmap: Record<string, any>,
    cmap: Record<number, string>
  ) => {
    const valid: any[] = [];
    const skippedRows: any[] = [];

    console.log("DB codes:", Object.keys(pmap));
    console.log("Blinkit codes:", items.map(i => String(i.item_code)));


    blinkitRows.forEach((item) => {
      const itemCode = String(item.item_code).trim(); // FIXED
  const product = pmap[itemCode];
  console.log("product name",product)
      if (!product) {
        skippedRows.push({
          itemCode: item.item_code,
          reason: "No matching product.blinkit_item_code",
        });
        return;
      }

      valid.push({
        sku: product.sku,
        itemCode: item.item_code,
        productName: item.product_description ?? product.name,
        price: item.mrp ?? product.mrp,
        qty: item.qty,
        barcode: item.barcode ?? product.barcode,
        barcodetype: "general",
        category: cmap[product.category],
      });
    });

    setRows(valid);
    setSkipped(skippedRows);
  };

  // category edit
  const updateCategory = (i: number, value: string) => {
    setRows((old) => {
      const c = [...old];
      c[i].category = value;
      return c;
    });
  };

  // ---------------------------------------------------------------------
  // Print labels
  // ---------------------------------------------------------------------
  const handleGenerateLabel = async () => {
  if (isPrinting) return; // prevent double clicks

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

    console.log("PDF raw response:", response);
    const success = PrintLabelService.openPdf(response);
    if (!success) console.error("Error handling PDF");

    onClose(false);
  } catch (e) {
    console.error("Print error:", e);
    toast.error("Failed to generate PDF");
  } finally {
    setIsPrinting(false);
  }
};


  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-5xl">
        <DialogHeader>
          <DialogTitle>Blinkit — Print Labels</DialogTitle>
          <DialogDescription>
            Auto-mapped Blinkit Excel file items → Products
          </DialogDescription>
        </DialogHeader>

        <div className="py-4 space-y-4">
          {/* skipped rows */}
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

          {/* Skeleton */}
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
                          onChange={(e) =>
                            updateCategory(i, e.target.value)
                          }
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

        <DialogFooter>
         <Button
  disabled={rows.length === 0 || isPrinting}
  onClick={handleGenerateLabel}
>
  {isPrinting ? "Generating..." : "Print Labels"}
</Button>

        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
