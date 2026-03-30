import {
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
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
import * as XLSX from "xlsx";
import { useState } from "react";
import {
  ProductCategoriesService,
  ProductCategory,
  ProductsService,
} from "@/middleware";
import { PrintLabelService } from "@/middleware/services/product-master/PrintLabelService";
import { toast } from "sonner";
import { Skeleton } from "@/components/ui/skeleton";

type BulkPrintLabelDialogProps = {
  onClose: () => void;
};

export default function BulkPrintLabelDialog({
  onClose,
}: BulkPrintLabelDialogProps) {
  const [rows, setRows] = useState<any[]>([]);
  const [skipped, setSkipped] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  const [allCategories, setAllCategories] = useState<ProductCategory[]>([]);

  const parseExcel = async (file: File) => {
    setIsLoading(true);
    setSkipped([]);

    // Step 1: Read Excel file
    const reader = new FileReader();
    reader.onload = async (e: any) => {
      const wb = XLSX.read(e.target.result, { type: "binary" });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const json = XLSX.utils.sheet_to_json(ws) as any[];

      // Step 2: Load ALL products (to map SKU → ID)
      const allProducts = await ProductsService.getAllProducts(); // you already use this in dropdown
      const skuMap: Record<string, any> = {};
      allProducts.forEach((p: any) => (skuMap[p.sku] = p));

      const validRows: any[] = [];
      const skippedRows: any[] = [];
      const productIds: number[] = [];

      // Step 3: Extract product IDs for rows
      for (let item of json) {
        const sku = item["SKU"];
        const product = skuMap[sku];

        if (!product) {
          skippedRows.push({ sku, reason: "SKU not found in DB" });
          continue;
        }

        productIds.push(product.id);
      }

      // Step 4: Fetch all products by ID in ONE API call
      const fetchedProducts = await ProductsService.getProductsByIds(productIds);

      // Step 5: Map ID → product for quick lookup
      const productById: Record<number, any> = {};
      fetchedProducts.forEach((p) => (productById[p.id] = p));

      const categoryData = await ProductCategoriesService.getProductCategories();
      setAllCategories(categoryData); // store in state for UI if needed

      // use freshly fetched data — not allCategories!
      const categoryMap: Record<number, string> = {};
      categoryData.forEach((c: any) => (categoryMap[c.id] = c.code));

      // Step 6: Process spreadsheet rows again
      for (let item of json) {
        const sku = item["SKU"];
        const excelPrice = item["Price"];
        const excelCategory = item["Category"]; // may be blank
        const qty = item["Quantity"];
        const type = item["BarcodeType"];

        const main = skuMap[sku];

        if (!main) {
          skippedRows.push({ sku, reason: "SKU not found in DB" });
          continue;
        }

        const product = productById[main.id];

        if (!product) {
          skippedRows.push({ sku, reason: "Product ID not found in DB" });
          continue;
        }

        const barcode =
          type === "amazon" || type === "FBA_UAE" ? product.fnsku : product.barcode;

        if (!barcode) {
          skippedRows.push({ sku, reason: "Missing barcode/fnsku for type" });
          continue;
        }

        // ✔ Get category code from category ID
        const productCategoryCode = categoryMap[product.category];

        // ✔ Use Excel category if present, otherwise fallback to mapped category code
        const finalCategory =
          excelCategory !== undefined && excelCategory !== ""
            ? excelCategory
            : productCategoryCode;

        const finalPrice =
          excelPrice !== undefined && excelPrice !== "" ? excelPrice : product.mrp;

        validRows.push({
          sku,
          price: finalPrice,
          qty,
          barcode,
          barcodetype: type,
          productName: product.name,
          category: finalCategory, // ✔ now correct category name/code
        });
      }

      setRows(validRows);
      setSkipped(skippedRows);
      setIsLoading(false);
    };

    reader.readAsBinaryString(file);
  };

  const handleGenerateLabel = () => {
    if (rows.length === 0) {
      toast.error("No valid rows to print");
      return;
    }

    PrintLabelService.generateLabel({
      sku: rows.map((r) => r.sku),
      price: rows.map((r) => r.price),
      productName: rows.map((r) => r.productName),
      barcode: rows.map((r) => r.barcode),
      category: rows.map((r) => r.category),
      barcodetype: rows.map((r) => r.barcodetype),
      quantity: rows.map((r) => r.qty),
    }).then((response) => {
      console.log("bulk file response", response);
      const success = PrintLabelService.openPdf(response);
      if (!success) console.error("Error handling PDF");

      onClose();
    });
  };

  const updateCategory = (index: number, value: string) => {
    setRows((prev) => {
      const copy = [...prev];
      copy[index].category = value;
      return copy;
    });
  };

  return (
    <>
      <DialogHeader className="px-6 pt-6">
        <DialogTitle>Bulk Print Labels</DialogTitle>
        <DialogDescription>
          Upload Excel file to generate multiple product labels
        </DialogDescription>
      </DialogHeader>

      <div className="px-6 py-4">
        <Input
          type="file"
          accept=".xlsx,.xls,.csv"
          onChange={(e) => parseExcel(e.target.files?.[0] as File)}
        />

        {isLoading && <p className="mt-4 text-sm text-gray-500">Processing…</p>}

        {skipped.length > 0 && (
          <div className="mt-4 p-3 border border-red-400 bg-red-50 text-red-700 rounded">
            <p className="font-semibold mb-2">Skipped Rows:</p>
            {skipped.map((s, i) => (
              <p key={i}>
                SKU: <b>{s.sku}</b> — {s.reason}
              </p>
            ))}
          </div>
        )}

        {isLoading ? (
          <Table className="w-full mt-6 border border-gray-200 rounded-lg">
            <TableHeader>
              <TableRow>
                <TableHead>SKU</TableHead>
                <TableHead>Price</TableHead>
                <TableHead>Product</TableHead>
                <TableHead>Category</TableHead>
                <TableHead>Barcode Type</TableHead>
                <TableHead>Barcode</TableHead>
                <TableHead>Qty</TableHead>
              </TableRow>
            </TableHeader>

            <TableBody>
              {Array.from({ length: 5 }).map((_, i) => (
                <TableRow key={i}>
                  <TableCell>
                    <Skeleton className="h-5 w-20" />
                  </TableCell>
                  <TableCell>
                    <Skeleton className="h-5 w-16" />
                  </TableCell>
                  <TableCell>
                    <Skeleton className="h-5 w-32" />
                  </TableCell>
                  <TableCell>
                    <Skeleton className="h-5 w-24" />
                  </TableCell>
                  <TableCell>
                    <Skeleton className="h-5 w-20" />
                  </TableCell>
                  <TableCell>
                    <Skeleton className="h-5 w-28" />
                  </TableCell>
                  <TableCell>
                    <Skeleton className="h-5 w-10" />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : (
          rows.length > 0 && (
            <Table className="w-full mt-6 border border-gray-200 rounded-lg">
              <TableHeader>
                <TableRow>
                  <TableHead>SKU</TableHead>
                  <TableHead>Price</TableHead>
                  <TableHead>Product</TableHead>
                  <TableHead>Category</TableHead>
                  <TableHead>Barcode Type</TableHead>
                  <TableHead>Barcode</TableHead>
                  <TableHead>Qty</TableHead>
                </TableRow>
              </TableHeader>

              <TableBody>
                {rows.map((r, i) => (
                  <TableRow key={i}>
                    <TableCell>{r.sku}</TableCell>
                    <TableCell className={r.priceAutoFilled ? "bg-yellow-100" : ""}>
                      {r.price}
                    </TableCell>

                    <TableCell>{r.productName}</TableCell>
                    <TableCell className="">
                      <Input
                        className={r.categoryAutoFilled ? "bg-yellow-100" : ""}
                        type="text"
                        value={r.category}
                        onChange={(e) => updateCategory(i, e.target.value)}
                      />
                    </TableCell>
                    <TableCell>{r.barcodetype}</TableCell>
                    <TableCell>{r.barcode}</TableCell>
                    <TableCell>{r.qty}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )
        )}
      </div>

      <DialogFooter className="px-6 pb-6">
        <Button disabled={rows.length === 0} onClick={handleGenerateLabel}>
          Print Labels
        </Button>
      </DialogFooter>
    </>
  );
}
