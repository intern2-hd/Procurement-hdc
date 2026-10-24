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
import { Loader2, Ticket } from "lucide-react";
import { toast } from "sonner";

interface VinculumHierarchyDialogProps {
  open: boolean;
  setOpen: (open: boolean) => void;
  onDownloadSuccess: () => void;
  selectedProducts?: { sku: string; name?: string | null; id?: number }[];
  initialTicketId?: number | null;
}

export function VinculumHierarchyDialog({
  open,
  setOpen,
  onDownloadSuccess,
  selectedProducts,
  initialTicketId,
}: VinculumHierarchyDialogProps) {
  const [products, setProducts] = useState<{ sku: string; name: string; id?: number }[]>([]);
  const [hierarchyMapping, setHierarchyMapping] = useState<Record<string, string>>({});
  const [isLoading, setIsLoading] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);

  // Ticket loading state
  const [ticketInput, setTicketInput] = useState<string>("");
  const [isLoadingTicket, setIsLoadingTicket] = useState(false);
  const [loadedTicketInfo, setLoadedTicketInfo] = useState<string | null>(null);

  // Bulk hierarchy code helper
  const [bulkCode, setBulkCode] = useState<string>("");

  useEffect(() => {
    if (open) {
      if (initialTicketId) {
        setTicketInput(String(initialTicketId));
        handleLoadByTicketNumber(initialTicketId);
      } else if (selectedProducts && selectedProducts.length > 0) {
        const mapped = selectedProducts.map((p) => ({
          sku: p.sku,
          name: p.name || p.sku,
          id: p.id,
        }));
        setProducts(mapped);

        const initialMap: Record<string, string> = {};
        mapped.forEach((p) => {
          initialMap[p.sku] = "";
        });
        setHierarchyMapping(initialMap);
        setIsLoading(false);
        setLoadedTicketInfo(null);
      } else {
        fetchProducts();
        setLoadedTicketInfo(null);
      }
    } else {
      setProducts([]);
      setHierarchyMapping({});
      setTicketInput("");
      setLoadedTicketInfo(null);
      setBulkCode("");
    }
  }, [open, selectedProducts, initialTicketId]);

  const handleLoadByTicketNumber = async (tId: number) => {
    if (!tId || isNaN(tId)) return;
    setIsLoadingTicket(true);
    try {
      const res = await ProductsService.getProductsByTicket(tId);
      if (!res.products || res.products.length === 0) {
        toast.info(`No SKUs found for Ticket #${tId}`);
        return;
      }
      const mapped = res.products.map((p) => ({
        sku: p.sku,
        name: p.name || p.sku,
        id: p.id,
      }));
      setProducts(mapped);
      const initialMap: Record<string, string> = {};
      mapped.forEach((p) => {
        initialMap[p.sku] = "";
      });
      setHierarchyMapping(initialMap);
      setLoadedTicketInfo(`Ticket #${tId}: ${res.project_name || ""}`);
      toast.success(`Loaded ${mapped.length} SKUs from Ticket #${tId}`);
    } catch (err: any) {
      console.error("Failed to load ticket products", err);
      toast.error(err?.message || `Failed to find Ticket #${tId}`);
    } finally {
      setIsLoadingTicket(false);
    }
  };

  const fetchProducts = async () => {
    setIsLoading(true);
    try {
      const response = await ProductsService.getVinculumPendingList();
      setProducts(response.products || []);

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

  const handleApplyBulkCode = () => {
    if (!bulkCode.trim()) return;
    const upper = bulkCode.trim().toUpperCase();
    setHierarchyMapping((prev) => {
      const updated = { ...prev };
      products.forEach((p) => {
        updated[p.sku] = upper;
      });
      return updated;
    });
    toast.success(`Applied "${upper}" to all ${products.length} SKUs`);
  };

  const handleDownload = async () => {
    setIsDownloading(true);
    try {
      const productIds = products
        .map((p) => p.id)
        .filter((id): id is number => typeof id === "number");

      const blob = await ProductsService.downloadVinculumExport(
        hierarchyMapping,
        productIds.length > 0 ? productIds : undefined,
      );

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
      <DialogContent className="max-w-2xl max-h-[85vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            Vinculum Export - Hierarchy Codes
            {products.length > 0 && (
              <span className="text-xs px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-300 font-normal">
                {products.length} SKUs
              </span>
            )}
          </DialogTitle>
        </DialogHeader>

        {/* ── Ticket Input & Bulk Hierarchy Tool Bar ── */}
        <div className="space-y-2 border-y py-3 bg-muted/20 -mx-6 px-6">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5 flex-1 min-w-[240px]">
              <Ticket className="h-4 w-4 text-muted-foreground shrink-0" />
              <Input
                type="number"
                placeholder="Enter Ticket # (e.g. 3595)"
                value={ticketInput}
                onChange={(e) => setTicketInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && ticketInput) {
                    handleLoadByTicketNumber(parseInt(ticketInput));
                  }
                }}
                className="h-8 text-xs"
              />
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={isLoadingTicket || !ticketInput}
                onClick={() => handleLoadByTicketNumber(parseInt(ticketInput))}
                className="h-8 text-xs whitespace-nowrap"
              >
                {isLoadingTicket ? (
                  <Loader2 className="h-3 w-3 animate-spin mr-1" />
                ) : null}
                Load Ticket SKUs
              </Button>
            </div>

            {products.length > 0 && (
              <div className="flex items-center gap-1.5">
                <Input
                  placeholder="Bulk Code (e.g. ACC)"
                  value={bulkCode}
                  onChange={(e) => setBulkCode(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") handleApplyBulkCode();
                  }}
                  className="h-8 w-32 text-xs uppercase"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={handleApplyBulkCode}
                  disabled={!bulkCode.trim()}
                  className="h-8 text-xs whitespace-nowrap"
                >
                  Apply All
                </Button>
              </div>
            )}
          </div>

          {loadedTicketInfo && (
            <p className="text-xs text-emerald-600 dark:text-emerald-400 font-medium truncate">
              ✓ {loadedTicketInfo}
            </p>
          )}
        </div>

        <div className="flex-1 overflow-y-auto pr-2 min-h-[220px]">
          {isLoading ? (
            <div className="flex justify-center py-12">
              <Loader2 className="h-8 w-8 animate-spin text-gray-500" />
            </div>
          ) : products.length === 0 ? (
            <div className="text-center py-12 text-gray-500 text-sm">
              No products loaded. Enter a ticket number above or select products from the table.
            </div>
          ) : (
            <div className="space-y-4 pt-2">
              <p className="text-xs text-muted-foreground">
                Enter Hierarchy Code for each product or use &quot;Apply All&quot; above before downloading.
              </p>
              <div className="border rounded-md divide-y max-h-[45vh] overflow-y-auto">
                {products.map((product) => (
                  <div key={product.sku} className="p-2.5 flex items-center gap-3 hover:bg-muted/30">
                    <div className="flex-1 overflow-hidden">
                      <p className="font-semibold text-xs tracking-wide text-foreground truncate">{product.sku}</p>
                      <p className="text-[11px] text-muted-foreground truncate">
                        {product.name}
                      </p>
                    </div>
                    <div className="w-40">
                      <Input
                        placeholder="Hierarchy Code"
                        value={hierarchyMapping[product.sku] || ""}
                        onChange={(e) =>
                          handleInputChange(product.sku, e.target.value)
                        }
                        className="h-8 text-xs uppercase"
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <DialogFooter className="mt-3 pt-2 border-t">
          <Button variant="outline" size="sm" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            size="sm"
            onClick={handleDownload}
            disabled={!allFilled || isDownloading || products.length === 0}
            className="bg-indigo-600 hover:bg-indigo-700 text-white"
          >
            {isDownloading ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Processing...
              </>
            ) : (
              `Download Export (${products.length})`
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
