import React, { useState, useEffect } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ProductsService } from "@/middleware/services/product-master/ProductsService";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

interface VinculumHierarchyDialogProps {
  open: boolean;
  setOpen: (open: boolean) => void;
  onDownloadSuccess: () => void;
}

export function VinculumHierarchyDialog({
  open,
  setOpen,
  onDownloadSuccess,
}: VinculumHierarchyDialogProps) {
  const [products, setProducts] = useState<{ sku: string; name: string }[]>([]);
  const [hierarchyMapping, setHierarchyMapping] = useState<Record<string, string>>(
    {},
  );
  const [isLoading, setIsLoading] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);

  useEffect(() => {
    if (open) {
      fetchProducts();
    } else {
      setProducts([]);
      setHierarchyMapping({});
    }
  }, [open]);

  const fetchProducts = async () => {
    setIsLoading(true);
    try {
      const response = await ProductsService.getVinculumPendingList();
      setProducts(response.products || []);

      // Initialize mapping
      const initialMap: Record<string, string> = {};
      (response.products || []).forEach((p: any) => {
        initialMap[p.sku] = "";
      });
      setHierarchyMapping(initialMap);
    } catch (error) {
      console.error("Failed to fetch vinculum list", error);
      toast.error("Failed to fetch pending products for Vinculum");
      setOpen(false);
    } finally {
      setIsLoading(false);
    }
  };

  const handleInputChange = (sku: string, value: string) => {
    setHierarchyMapping((prev) => ({
      ...prev,
      [sku]: value.toUpperCase(),
    }));
  };

  const handleDownload = async () => {
    setIsDownloading(true);
    try {
      const blob = await ProductsService.downloadVinculumExport(hierarchyMapping);

      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `vinculum_pending_export_${new Date()
        .toISOString()
        .replace(/[:.]/g, "")}.xlsx`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);

      toast.success("Vinculum generation export successful!");
      onDownloadSuccess();
      setOpen(false);
    } catch (error) {
      console.error("Vinculum export failed", error);
      toast.error("Failed to download Vinculum export");
    } finally {
      setIsDownloading(false);
    }
  };

  const allFilled =
    products.length > 0 &&
    products.every((p) => hierarchyMapping[p.sku]?.trim() !== "");

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-w-2xl max-h-[80vh] flex flex-col">
        <DialogHeader>
          <DialogTitle>Vinculum Export - Hierarchy Codes</DialogTitle>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto pr-2">
          {isLoading ? (
            <div className="flex justify-center py-12">
              <Loader2 className="h-8 w-8 animate-spin text-gray-500" />
            </div>
          ) : products.length === 0 ? (
            <div className="text-center py-8 text-gray-500">
              No products pending for Vinculum.
            </div>
          ) : (
            <div className="space-y-4">
              <p className="text-sm text-gray-600 dark:text-gray-400">
                Please provide the Hierarchy Code for each product before
                downloading.
              </p>
              <div className="border rounded-md divide-y">
                {products.map((product) => (
                  <div key={product.sku} className="p-3 flex items-center gap-4">
                    <div className="flex-1 overflow-hidden">
                      <p className="font-medium text-sm truncate">{product.sku}</p>
                      <p className="text-xs text-gray-500 truncate">
                        {product.name}
                      </p>
                    </div>
                    <div className="w-1/3">
                      <Input
                        placeholder="Enter Hierarchy Code"
                        value={hierarchyMapping[product.sku] || ""}
                        onChange={(e) =>
                          handleInputChange(product.sku, e.target.value)
                        }
                        className="uppercase"
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <DialogFooter className="mt-4">
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            onClick={handleDownload}
            disabled={!allFilled || isDownloading || products.length === 0}
          >
            {isDownloading ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Processing...
              </>
            ) : (
              "Download"
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
