import { useRef, useEffect, useState } from "react";
import { Checkbox } from "@/components/ui/checkbox";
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
import { ProductBrand } from "@/middleware/models/product-master/ProductBrand";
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
  brands: ProductBrand[];
  sub_category: ProductSubCategory[];
  sizes: ProductSize[];
  hsn_code: HsnCode[];
  selectedProductIds: number[];
  onViewProduct: (productId: number) => void;
  onToggleProductSelection: (productId: number, checked: boolean) => void;
  hasMore: boolean;
  onLoadMore: () => void;
  isLoading: boolean;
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
  brands,
  sub_category,
  sizes,
  hsn_code,
  selectedProductIds,
  onViewProduct,
  onToggleProductSelection,
  hasMore,
  onLoadMore,
  isLoading,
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

  const getBrandName = (brandId: number | undefined) => {
    if (!brandId) return "N/A";
    const brand = brands.find((b) => b.id === brandId);
    return brand?.name || "N/A";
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
      key: "brand",
      label: "Brand",
      render: (product) => getBrandName(product.brand),
    },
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
  ];

  const defaultVisibleColumns: (keyof Product)[] = [
    "sku",
    "name",
    "category",
    "available_stock",
    "brand",
    "mrp",
    "asp",
  ];

  const loadSavedColumns = (): (keyof Product)[] => {
    if (typeof window === "undefined") return defaultVisibleColumns;
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as (keyof Product)[];
        return parsed.length > 0 ? parsed : defaultVisibleColumns;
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
              {role !== undefined && [1, 4, 7].includes(role) && (
                <TableHead>Select</TableHead>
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
                    (role !== undefined && [1, 4, 7].includes(role) ? 1 : 0) +
                    visibleColumns.length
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
                  {role !== undefined && [1, 4, 7].includes(role) && (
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
