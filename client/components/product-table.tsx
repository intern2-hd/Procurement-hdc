import { useRef, useEffect, useState } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { Check, X } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import useStore from "@/stores/authStore";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ProductSize } from "@/middleware/models/product-master/ProductSize";
import { HsnCode } from "@/middleware/models/product-master/HsnCode";
import { Product } from "@/middleware/models/product-master/Product";
import { ProductCategory } from "@/middleware/models/product-master/ProductCategory";
import { ProductSubCategory } from "@/middleware/models/product-master/ProductSubCategory";
import { OrderSkuService } from "@/middleware/services/project-house/pendencyServices";
import { formatDistanceToNow, differenceInMilliseconds } from "date-fns";
interface ProductTableProps {
  products: Product[];
  categories: ProductCategory[];
  sub_category: ProductSubCategory[];
  sizes: ProductSize[];
  hsn_code: HsnCode[];
  selectedProductIds: number[];
  onViewProduct: (productId: number) => void;
  onToggleProductSelection: (productId: number, checked: boolean) => void;
  onToggleAllSelection?: (checked: boolean) => void;
  hasMore: boolean;
  onLoadMore: () => void;
  isLoading: boolean;
  showSelection?: boolean;
}

interface ColumnConfig {
  key: keyof Product;
  label: string;
  alignRight?: boolean;
  render?: (product: Product) => React.ReactNode;
}

const STORAGE_KEY = "product-table-visible-columns";

export const ProductTable = ({
  products,
  categories,
  sub_category,
  sizes,
  hsn_code,
  selectedProductIds,
  onViewProduct,
  onToggleProductSelection,
  onToggleAllSelection,
  hasMore,
  onLoadMore,
  isLoading,
  showSelection = true,
}: ProductTableProps) => {
  const tableEndRef = useRef<HTMLDivElement>(null);
  const role = useStore((state) => state.user?.role);
  const [lastStockUploadTime, setLastStockUploadTime] = useState<string | null>(
    null,
  );

  const getCategoryName = (categoryId: number | undefined) => {
    if (!categoryId) return "N/A";
    const category = categories.find((c) => c.id === categoryId);
    return category?.code || "N/A";
  };

  const getSubCategoryName = (subCategoryId: number | undefined) => {
    if (!subCategoryId) return "N/A";
    const subCategory = sub_category.find((sc) => sc.id === subCategoryId);
    return subCategory?.code || "N/A";
  };

  const getSizeName = (sizeId: number | undefined) => {
    if (!sizeId) return "N/A";
    const size = sizes.find((s) => s.id === sizeId);
    return size?.name || "N/A";
  };

  const getHsnName = (hsnId: number | undefined) => {
    if (!hsnId) return "N/A";
    const hsn = hsn_code.find((h) => h.id === hsnId);
    return hsn ? `${hsn.tax}% - ${hsn.code}` : "N/A";
  };

  const columnConfigs: ColumnConfig[] = [
    { key: "sku", label: "SKU" },
    { key: "name", label: "Name" },
    {
      key: "category",
      label: "Category",
      render: (product) => getCategoryName(product.category),
    },
    {
      key: "available_stock",
      label: "Available Stock",
      render: (product) =>
        product.available_stock !== undefined ? product.available_stock : "N/A",
    },

    // {
    //   key: "sub_category",
    //   label: "Sub Category",
    //   render: (product) => getSubCategoryName(product.sub_category),
    // },
    { key: "size", label: "Size", render: (product) => getSizeName(product.size) },
    { key: "hsn", label: "HSN", render: (product) => getHsnName(product.hsn) },
    { key: "barcode", label: "Barcode" },
    { key: "asin", label: "ASIN(Amazon)" },
    { key: "myntra_style_id", label: "Myntra Style Code" },
    { key: "nykaa_style_id", label: "Nykaa Style Code" },
    { key: "nykaa_fashion_style_id", label: "Nykaa Fashion Style Code" },
    { key: "color", label: "Color" },
    { key: "unit_of_measure", label: "Unit of Measure" },
    { key: "material", label: "Material" },
    { key: "weight", label: "Weight" },
    { key: "height_dimension", label: "Height" },
    { key: "width_dimension", label: "Width" },
    { key: "length_dimesnion", label: "Length" },
    {
      key: "calculated_mrp",
      label: "Calculated MRP",
      alignRight: true,
      render: (product) =>
        product.calculated_mrp ? `₹${product.calculated_mrp}` : "N/A",
    },
    { key: "fnsku", label: "FNSKU" },
    {
      key: "mrp",
      label: "MRP",
      alignRight: true,
      render: (product) => (product.mrp ? `₹${product.mrp}` : "N/A"),
    },
    {
      key: "cop",
      label: "COP",
      alignRight: true,
      render: (product) => (product.cop ? `₹${product.cop}` : "N/A"),
    },
    {
      key: "landing_price",
      label: "Landing Price",
      alignRight: true,
      render: (product) =>
        product.landing_price ? `₹${product.landing_price}` : "N/A",
    },
    {
      key: "cogs",
      label: "COGS",
      alignRight: true,
      render: (product) => (product.cogs ? `₹${product.cogs}` : "N/A"),
    },
    {
      key: "asp",
      label: "ASP",
      alignRight: true,
      render: (product) => (product.asp ? `₹${product.asp}` : "N/A"),
    },
    { key: "description", label: "Description" },
    { key: "remark", label: "Remark" },
    { key: "created_by", label: "Created By" },
    { key: "updated_by", label: "Updated By" },
    {
      key: "competitor_price",
      label: "Competitor Price",
      alignRight: true,
      render: (product) =>
        product.competitor_price ? `₹${product.competitor_price}` : "N/A",
    },
    {
      key: "min_launch_qty",
      label: "Min Launch Qty",
      alignRight: true,
      render: (product) =>
        product.min_launch_qty != null ? product.min_launch_qty : "N/A",
    },
    {
      key: "pending_actions",
      label: "Pending Actions",
      render: (product) => {
        if (product.is_product_approved)
          return <span className="text-emerald-600 font-medium text-xs">None</span>;

        const isProcured = product.procurement_types?.some(
          (pt: any) => pt.name === "Procured" || pt.id === 2,
        );
        const isInHouse = product.procurement_types?.some(
          (pt: any) =>
            pt.name === "In-House" ||
            pt.name === "Job Work" ||
            pt.id === 1 ||
            pt.id === 3,
        );

        const stage2Missing: string[] = [];
        if (!product.procurement_types || product.procurement_types.length === 0) {
          stage2Missing.push("Procurement Type");
        }
        if (!product.name || !product.description) stage2Missing.push("Name/Desc");
        if (!product.mrp || !product.asp || !product.cop)
          stage2Missing.push("Pricing");
        if (product.cogs == null || product.cogs <= 0) stage2Missing.push("COGS");
        if (product.requires_dimensions !== false) {
          if (
            !product.weight ||
            !product.height_dimension ||
            !product.length_dimension ||
            !product.width_dimension
          )
            stage2Missing.push("Dimensions");
        }
        if (isInHouse && !product.min_batch_qty) stage2Missing.push("Min Batch");
        if (isInHouse && !product.has_bom) stage2Missing.push("BOM");
        if (!product.hsn) stage2Missing.push("HSN");

        const parallelMissing: string[] = [];
        if (product.competitor_price == null)
          parallelMissing.push("Competitor Price");
        if (product.min_launch_qty == null) parallelMissing.push("Min Launch Qty");
        if (product.is_bundle && product.has_packaging_bom === false) {
          parallelMissing.push("BOM Packaging Component");
        }

        const renderParallelTags = () => {
          return parallelMissing.map((m) => (
            <span
              key={m}
              className="px-2 py-0.5 bg-orange-100 text-orange-700 dark:bg-orange-950/30 dark:text-orange-400 border border-transparent dark:border-orange-900/50 rounded text-xs leading-tight whitespace-nowrap"
            >
              {m}
            </span>
          ));
        };

        if (stage2Missing.length > 0) {
          return (
            <div className="flex flex-wrap gap-1 max-w-[200px]">
              {stage2Missing.map((m) => (
                <span
                  key={m}
                  className="px-2 py-0.5 bg-rose-100 text-rose-700 dark:bg-rose-950/30 dark:text-rose-400 border border-transparent dark:border-rose-900/50 rounded text-xs leading-tight whitespace-nowrap"
                >
                  {m}
                </span>
              ))}
              {renderParallelTags()}
            </div>
          );
        }

        if (product.requires_barcode_sku !== false && !product.barcode) {
          return (
            <div className="flex flex-wrap gap-1 max-w-[200px]">
              <span className="px-2 py-0.5 bg-amber-100 text-amber-700 dark:bg-amber-950/30 dark:text-amber-400 border border-transparent dark:border-amber-900/50 rounded text-xs whitespace-nowrap">
                Barcode
              </span>
              {renderParallelTags()}
            </div>
          );
        }

        if (product.is_bundle && product.has_packaging_bom === false) {
          return (
            <div className="flex flex-wrap gap-1 max-w-[200px]">
              {renderParallelTags()}
            </div>
          );
        }

        const stage4Missing: string[] = [];
        if (!product.created_in_vinculum) stage4Missing.push("Vinculum");
        if (!product.created_in_tally) stage4Missing.push("Tally");
        if (stage4Missing.length > 0) {
          return (
            <div className="flex flex-wrap gap-1 max-w-[200px]">
              {stage4Missing.map((m) => (
                <span
                  key={m}
                  className="px-2 py-0.5 bg-blue-100 text-blue-700 dark:bg-blue-950/30 dark:text-blue-400 border border-transparent dark:border-blue-900/50 rounded text-xs leading-tight whitespace-nowrap"
                >
                  {m}
                </span>
              ))}
              {renderParallelTags()}
            </div>
          );
        }

        if (parallelMissing.length > 0) {
          return (
            <div className="flex flex-wrap gap-1 max-w-[200px]">
              {renderParallelTags()}
            </div>
          );
        }

        return (
          <span className="px-2 py-0.5 bg-purple-100 text-purple-700 dark:bg-purple-950/30 dark:text-purple-400 border border-transparent dark:border-purple-900/50 rounded text-xs whitespace-nowrap">
            Approval
          </span>
        );
      },
    },
    {
      key: "is_product_approved",
      label: "Approved",
      render: (product) => {
        let slaText = "";
        let isOverdue = false;
        if (!product.is_product_approved && product.created_at) {
          // The database returns an IST time but falsely tagged as UTC.
          // By stripping the timezone suffix, JS parses it in the user's local timezone (IST).
          let dateStr = product.created_at;
          if (!dateStr.includes("T") && dateStr.includes(" ")) {
            dateStr = dateStr.replace(" ", "T");
          }
          const rawDateStr = dateStr.replace(/([+-]\d{2}:?\d{2}|Z)$/, "");
          const start = new Date(rawDateStr);
          const now = new Date();
          const diffInMs = now.getTime() - start.getTime();

          if (diffInMs >= 0) {
            isOverdue = diffInMs >= 48 * 60 * 60 * 1000;

            const secs = Math.floor(diffInMs / 1000);
            const mins = Math.floor(secs / 60);
            const hrs = Math.floor(mins / 60);
            const days = Math.floor(hrs / 24);

            if (days > 0) {
              const rHrs = hrs % 24;
              const rMins = mins % 60;
              slaText = `${days}d ${rHrs}h ${rMins}m`;
            } else if (hrs > 0) {
              const rMins = mins % 60;
              slaText = `${hrs}h ${rMins}m`;
            } else if (mins > 0) {
              const rSecs = secs % 60;
              slaText = `${mins}m ${rSecs}s`;
            } else {
              slaText = `${secs}s`;
            }
          }
        }

        return (
          <div className="flex flex-col items-start gap-1">
            <div className="flex justify-start">
              {product.is_product_approved ? (
                <div className="bg-emerald-100 dark:bg-emerald-950/30 p-1 rounded-full">
                  <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                </div>
              ) : (
                <div className="bg-rose-100 dark:bg-rose-950/30 p-1 rounded-full">
                  <X className="h-3 w-3 text-rose-600 dark:text-rose-400" />
                </div>
              )}
            </div>
            {!product.is_product_approved && slaText && (
              <span
                className={cn(
                  "text-[9px] font-black uppercase tracking-tighter whitespace-nowrap px-1.5 py-0.5 rounded-sm mt-0.5 border",
                  isOverdue
                    ? "text-rose-600 bg-rose-50 border-rose-200 animate-pulse dark:text-rose-400 dark:bg-rose-950/40 dark:border-rose-900/50"
                    : "text-slate-500 bg-slate-100 border-slate-200 dark:text-slate-400 dark:bg-slate-800/60 dark:border-slate-700/80",
                )}
              >
                {isOverdue ? `overdue by ${slaText}` : `waiting for ${slaText}`}
              </span>
            )}
          </div>
        );
      },
    },
  ];

  const defaultVisibleColumns: (keyof Product)[] = [
    "sku",
    "name",
    "category",
    "available_stock",
    "mrp",
    "asp",
    "pending_actions",
    "is_product_approved",
  ];

  const loadSavedColumns = (): (keyof Product)[] => {
    if (typeof window === "undefined") return defaultVisibleColumns;
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as (keyof Product)[];
        if (parsed.length > 0) {
          // Ensure "pending_actions" and "is_product_approved" are default selected
          const merged = [...parsed];
          if (!merged.includes("pending_actions")) {
            merged.push("pending_actions");
          }
          if (!merged.includes("is_product_approved")) {
            merged.push("is_product_approved");
          }
          return merged;
        }
      }
    } catch (error) {
      console.error("Failed to load column config", error);
    }
    return defaultVisibleColumns;
  };

  const [visibleColumns, setVisibleColumns] =
    useState<(keyof Product)[]>(loadSavedColumns);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(visibleColumns));
    } catch (error) {
      console.error("Failed to save column config", error);
    }
  }, [visibleColumns]);

  const fetchLastStockUploadTime = async () => {
    try {
      const res = await OrderSkuService.getLastStockUploadTime();
      setLastStockUploadTime(res.last_stock_upload_time);
    } catch (err) {
      console.error("Failed to load stock timestamp:", err);
    }
  };

  useEffect(() => {
    fetchLastStockUploadTime();
  }, []);

  useEffect(() => {
    if (!tableEndRef.current) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && hasMore && !isLoading) {
          onLoadMore();
        }
      },
      { threshold: 0.5 },
    );
    observer.observe(tableEndRef.current);
    return () => {
      if (tableEndRef.current) observer.unobserve(tableEndRef.current);
    };
  }, [hasMore, onLoadMore, isLoading]);

  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline">Select Columns</Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            className="w-48"
            onCloseAutoFocus={(e) => e.preventDefault()}
            style={{ maxHeight: "300px", overflowY: "auto" }}
          >
            {columnConfigs.map((col) => (
              <DropdownMenuCheckboxItem
                key={col.key}
                checked={visibleColumns.includes(col.key)}
                onCheckedChange={(checked) =>
                  setVisibleColumns((prev) =>
                    checked
                      ? [...prev, col.key]
                      : prev.filter((key) => key !== col.key),
                  )
                }
                onSelect={(e) => e.preventDefault()}
              >
                {col.label}
              </DropdownMenuCheckboxItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        {lastStockUploadTime && (
          <div className="text-xs italic text-center text-gray-600">
            Stock Updated:{" "}
            {formatDistanceToNow(new Date(lastStockUploadTime), {
              addSuffix: true,
            })}
          </div>
        )}
      </div>

      <div className="rounded-md border overflow-hidden">
        <Table>
          <TableHeader className="sticky top-0 bg-background z-10">
            <TableRow>
              {role !== undefined && [1, 4, 7].includes(role) && showSelection && (
                <TableHead className="w-12">
                  {onToggleAllSelection ? (
                    <div className="flex items-center gap-1.5">
                      <Checkbox
                        checked={
                          products.length > 0 &&
                          products.every((p) => selectedProductIds.includes(p.id ?? 0))
                        }
                        onCheckedChange={(checked) =>
                          onToggleAllSelection(Boolean(checked))
                        }
                        aria-label="Select all"
                      />
                      <span>Select</span>
                    </div>
                  ) : (
                    "Select"
                  )}
                </TableHead>
              )}
              {columnConfigs
                .filter((col) => visibleColumns.includes(col.key))
                .map((col) => (
                  <TableHead
                    key={col.key}
                    className={col.alignRight ? "text-right" : ""}
                  >
                    {col.label}
                  </TableHead>
                ))}
            </TableRow>
          </TableHeader>

          <TableBody>
            {products.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={
                    (role !== undefined && [1, 4, 7].includes(role) && showSelection
                      ? 1
                      : 0) + visibleColumns.length
                  }
                  className="text-center py-4 text-muted-foreground"
                >
                  No products match your search.
                </TableCell>
              </TableRow>
            ) : (
              products.map((product, index) => (
                <TableRow
                  key={`${product.id}-${index}`}
                  className="cursor-pointer hover:bg-muted/50"
                  onClick={() => onViewProduct(product.id ?? 0)}
                >
                  {role !== undefined &&
                    [1, 4, 7].includes(role) &&
                    showSelection && (
                      <TableCell>
                        <Checkbox
                          checked={selectedProductIds.includes(product.id ?? 0)}
                          onCheckedChange={(checked) =>
                            onToggleProductSelection(
                              product.id ?? 0,
                              Boolean(checked),
                            )
                          }
                          onClick={(e) => e.stopPropagation()}
                        />
                      </TableCell>
                    )}
                  {columnConfigs
                    .filter((col) => visibleColumns.includes(col.key))
                    .map((col) => (
                      <TableCell
                        key={col.key}
                        className={col.alignRight ? "text-right" : ""}
                      >
                        {col.render
                          ? col.render(product)
                          : (product[col.key] as any) ?? "N/A"}
                      </TableCell>
                    ))}
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
        <div ref={tableEndRef} />
      </div>
    </div>
  );
};
