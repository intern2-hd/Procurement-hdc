"use client";

import React, { useCallback, useMemo, useState, useEffect } from "react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { MultiSelect } from "@/components/ui/multi-select";
import { Button } from "@/components/ui/button";
import ImageBombingCarouselDialog from "./ui/ImageBombingCarouselDialog"; // kept for backward compatibility if you need modal elsewhere
import { Label } from "@/components/ui/label";
import { FaSpinner } from "react-icons/fa";
import { ChevronLeft, ChevronRight, X as XIcon } from "lucide-react";

import { ProductBombingSku } from "@/middleware/services/product-master/ProductBomingService";
import { is } from "date-fns/locale";

interface BomRow {
  id?: number;
  sku: string;
  unit_of_measure: string | null;
  quantity: number | "";
  level: number;
  image_url?: string | null;
  type?: string | null;
}

interface BOMFormProps {
  bomingSkus: ProductBombingSku[];
  bombingFormState: {
    bombingData: BomRow[];
    selectedSkus?: string[];
    unitOfMeasure?: string;
  };
  handleBombingFormChange: (field: string, value: any) => void;
  isLoadingSkus?: boolean;
  bombingMessage?: { type: string; text: string };
  isBundle: boolean;
}

export default function BOMForm({
  bomingSkus,
  bombingFormState,
  handleBombingFormChange,
  isLoadingSkus,
  bombingMessage,
  isBundle,
}: BOMFormProps) {
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [drawerIndex, setDrawerIndex] = useState(0);
  const [drawerImages, setDrawerImages] = useState<string[]>([]);
  const bombingData = bombingFormState?.bombingData ?? [];

  // --- Helpers --------------------------------------------------------------

  // Build options for MultiSelect
  const multiOptions = useMemo(
    () =>
      (bomingSkus ?? []).map((item) => ({
        value: item.sku,
        label: item.sku,
        renderLabel: (
          <div className="flex flex-col">
            <span className="font-medium">{item.sku}</span>
            {item.name && (
              <span className="text-xs text-muted-foreground">{item.name}</span>
            )}
          </div>
        ),
      })),
    [bomingSkus, isBundle],
  );

  // Build selected for MultiSelect from bombing data
  const multiSelected = useMemo(
    () =>
      (bombingData ?? []).map((item) => {
        const skuData = (bomingSkus ?? []).find((s) => s.sku === item.sku);
        return {
          value: item.sku,
          label: item.sku,
          renderLabel: (
            <div className="flex flex-col">
              <span className="font-medium">{item.sku}</span>
              {skuData?.name && (
                <span className="text-xs text-muted-foreground">
                  {skuData.name}
                </span>
              )}
            </div>
          ),
        };
      }),
    [bombingData, bomingSkus],
  );

  // Open drawer with images (we'll show all selected SKUs' images, with clicked one first)
  const handleOpenDrawer = useCallback(
    (clickedSku: string) => {
      const imgs: string[] = [];
      // prefer clicked sku's image first
      const clicked = bombingData.find((b) => b.sku === clickedSku);
      if (clicked?.image_url)
        imgs.push(...clicked.image_url.split(",").map((u) => u.trim()));

      // then add others (unique)
      bombingData.forEach((b) => {
        if (b.sku === clickedSku) return;
        if (b.image_url) {
          b.image_url
            .split(",")
            .map((u) => u.trim())
            .forEach((u) => {
              if (!imgs.includes(u)) imgs.push(u);
            });
        }
      });

      if (imgs.length === 0) {
        // nothing to show — keep fallback placeholder
        imgs.push("https://placehold.co/600x400/e2e8f0/7b7b7b?text=No+Image");
      }

      setDrawerImages(imgs);
      setDrawerIndex(0);
      setIsDrawerOpen(true);
    },
    [bombingData],
  );

  // Close drawer & clear
  const handleCloseDrawer = useCallback(() => {
    setIsDrawerOpen(false);
    setDrawerImages([]);
    setDrawerIndex(0);
  }, []);

  // Keyboard navigation for drawer
  useEffect(() => {
    if (!isDrawerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") handleCloseDrawer();
      if (e.key === "ArrowLeft") setDrawerIndex((i) => Math.max(0, i - 1));
      if (e.key === "ArrowRight")
        setDrawerIndex((i) => Math.min(drawerImages.length - 1, i + 1));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isDrawerOpen, drawerImages.length, handleCloseDrawer]);

  // MultiSelect change handler (keeps current pattern)
  const handleSkuBombingChangeWithTable = useCallback(
    (selectedItems: any) => {
      const currentSelectedSkus = selectedItems.map((item: any) => item.value);

      // Keep only currently selected bom rows
      const newBombingData: BomRow[] = (bombingData || [])
        .filter((item) => currentSelectedSkus.includes(item.sku))
        .map((item) => {
          if (!item.type) {
            const match = bomingSkus.find((b) => b.sku === item.sku);
            if (match?.type) {
              return { ...item, type: match.type };
            }
          }
          return item;
        });

      // Add new SKUs (no id, backend will create)
      currentSelectedSkus.forEach((sku: string) => {
        if (!newBombingData.find((item) => item.sku === sku)) {
          const selectedSkuData = bomingSkus.find((b) => b.sku === sku);
          newBombingData.push({
            // id intentionally undefined for new rows
            sku,
            unit_of_measure: selectedSkuData?.unit_of_measure ?? null,
            quantity: "",
            level: 1,
            image_url: selectedSkuData?.image_url ?? null,
            type: selectedSkuData?.type ?? null,
          });
        }
      });

      // Fire single update method
      handleBombingFormChange("bombingData", newBombingData);
      handleBombingFormChange("selectedSkus", currentSelectedSkus);
    },
    [bomingSkus, bombingData, handleBombingFormChange],
  );

  // Quantity stepper helpers
  const updateQuantityForSku = useCallback(
    (sku: string, newQuantity: number) => {
      const updated = (bombingData || []).map((row) =>
        row.sku === sku ? { ...row, quantity: Math.max(Number(newQuantity)) } : row,
      );
      handleBombingFormChange("bombingData", updated);
    },
    [bombingData, handleBombingFormChange],
  );

  const increment = (sku: string) => {
    const curr = bombingData.find((r) => r.sku === sku);
    updateQuantityForSku(sku, (curr?.quantity ?? 0) + 1);
  };

  const decrement = (sku: string) => {
    const curr = bombingData.find((r) => r.sku === sku);
    updateQuantityForSku(sku, Math.max(0, (curr?.quantity ?? 0) - 1));
  };

  // Input change (typed number)
  const handleQuantityChange = (sku: string, value: string) => {
    // allow empty input
    if (value === "") {
      const updated = bombingData.map((row) =>
        row.sku === sku
          ? {
              ...row,
              quantity: "",
            }
          : row,
      );

      handleBombingFormChange("bombingData", updated);

      return;
    }

    const num = parseFloat(value);

    if (isNaN(num)) return;

    updateQuantityForSku(sku, Math.max(0, num));
  };

  // Utility: friendly safe image url for <img>
  const safeImg = (url?: string | null) =>
    url && url.trim().length > 0
      ? url.split(",")[0].trim()
      : "https://placehold.co/48x48/e2e8f0/7b7b7b?text=N/A";

  // --------------------------------------------------------------
  return (
    <>
      <div className="space-y-4 pt-4 border-t mt-4 px-4 md:px-6">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-semibold">Product Boming Selection</h3>
          {bombingMessage?.text && (
            <div
              className={`text-sm px-3 py-1 rounded-full ${
                bombingMessage.type === "error"
                  ? "bg-red-100 text-red-700"
                  : "bg-green-100 text-green-700"
              }`}
            >
              {bombingMessage.text}
            </div>
          )}
        </div>

        {/* SKU MultiSelect */}
        <div className="space-y-2">
          <Label htmlFor="bombingSkus">SKUs</Label>
          {isLoadingSkus ? (
            <div className="w-full flex items-center justify-center p-4 bg-gray-100 rounded-md">
              <FaSpinner className="animate-spin text-gray-500 mr-2" />
              <span className="text-gray-500">Loading SKUs...</span>
            </div>
          ) : (
            <MultiSelect
              options={multiOptions}
              selected={multiSelected}
              onChange={handleSkuBombingChangeWithTable}
              placeholder="Select SKUs..."
            />
          )}
        </div>

        {/* Table */}
        {bombingData.length > 0 ? (
          <div className="space-y-2">
            <h4 className="font-medium">Selected SKUs</h4>

            <div className="overflow-x-auto rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-[220px]">SKU</TableHead>
                    <TableHead className="w-[140px]">Unit</TableHead>
                    <TableHead className="w-[160px] text-center">
                      Quantity
                    </TableHead>
                    <TableHead className="w-[120px] text-center">Level</TableHead>
                    <TableHead className="w-[100px]">Images</TableHead>
                  </TableRow>
                </TableHeader>

                <TableBody>
                  {bombingData.map((item) => (
                    <TableRow
                      key={item.sku}
                      className="hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors"
                    >
                      <TableCell className="flex items-center gap-3">
                        <div
                          className="w-12 h-12 rounded-md overflow-hidden flex-shrink-0 border bg-white"
                          title={item.sku}
                        >
                          <img
                            src={safeImg(item.image_url)}
                            alt={item.sku}
                            className="w-full h-full object-cover cursor-pointer transform transition-transform duration-200 hover:scale-110"
                            onClick={() => handleOpenDrawer(item.sku)}
                            onError={(e) => {
                              e.currentTarget.src =
                                "https://placehold.co/48x48/e2e8f0/7b7b7b?text=N/A";
                            }}
                          />
                        </div>
                        <div className="min-w-0">
                          <div className="font-medium truncate">{item.sku}</div>
                          <div className="text-xs text-muted-foreground truncate">
                            {(() => {
                              const bsku = (bomingSkus ?? []).find(
                                (s) => s.sku === item.sku,
                              );
                              return bsku?.name ? bsku.name : null;
                            })()}
                          </div>
                        </div>
                      </TableCell>

                      <TableCell>{item.unit_of_measure ?? "N/A"}</TableCell>

                      <TableCell className="text-center">
                        <div className="inline-flex items-center rounded-md border px-2 py-1">
                          <button
                            type="button"
                            onClick={() => decrement(item.sku)}
                            className="px-2 py-1 text-sm leading-none disabled:opacity-50"
                            aria-label={`Decrease ${item.sku}`}
                          >
                            –
                          </button>

                          <Input
                            type="number"
                            step="0.001"
                            value={item.quantity ?? ""}
                            onChange={(e) =>
                              handleQuantityChange(item.sku, e.target.value)
                            }
                            className="w-20 mx-2 text-center p-1"
                            min="0"
                            placeholder="Qty"
                          />

                          <button
                            type="button"
                            onClick={() => increment(item.sku)}
                            className="px-2 py-1 text-sm leading-none"
                            aria-label={`Increase ${item.sku}`}
                          >
                            +
                          </button>
                        </div>
                      </TableCell>

                      <TableCell className="text-center">
                        <select
                          value={item.level ?? 1}
                          onChange={(e) => {
                            const updated = bombingData.map((row) =>
                              row.sku === item.sku
                                ? {
                                    ...row,
                                    level: Number(e.target.value),
                                  }
                                : row,
                            );

                            handleBombingFormChange("bombingData", updated);
                          }}
                          className="border rounded-md px-2 py-1 bg-background"
                        >
                          <option value={1}>Level 1</option>
                          <option value={2}>Level 2</option>
                          <option value={3}>Level 3</option>
                          <option value={4}>Level 4</option>
                        </select>
                      </TableCell>

                      <TableCell>
                        {item.image_url ? (
                          <img
                            src={safeImg(item.image_url)}
                            alt={item.sku}
                            className="w-12 h-12 object-cover cursor-pointer rounded-md"
                            onClick={() => handleOpenDrawer(item.sku)}
                            onError={(e) => {
                              e.currentTarget.src =
                                "https://placehold.co/48x48/e2e8f0/7b7b7b?text=N/A";
                            }}
                          />
                        ) : (
                          <div className="w-12 h-12 bg-gray-100 flex items-center justify-center rounded-md text-xs text-gray-500">
                            N/A
                          </div>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </div>
        ) : (
          <div className="text-sm text-gray-500">No SKUs selected for BOM.</div>
        )}

        {/* Keep existing modal dialog export (unused here) */}
        <ImageBombingCarouselDialog
          open={false}
          onOpenChange={() => {}}
          images={[]}
        />
      </div>

      {/* RIGHT SIDE DRAWER ---------------------------------------------------- */}
      <div
        aria-hidden={!isDrawerOpen}
        className={`fixed inset-y-0 right-0 z-50 transform transition-transform duration-300 ${
          isDrawerOpen ? "translate-x-0" : "translate-x-full"
        }`}
        style={{ width: "420px", maxWidth: "95vw" }}
      >
        <div className="h-full bg-white dark:bg-gray-900 shadow-2xl flex flex-col">
          <div className="px-4 py-3 border-b flex items-center justify-between">
            <div className="flex items-center gap-3">
              <button
                aria-label="close drawer"
                onClick={handleCloseDrawer}
                className="p-1 rounded hover:bg-gray-100 dark:hover:bg-gray-800"
              >
                <XIcon className="w-5 h-5" />
              </button>
              <div className="text-sm font-medium">Image Preview</div>
            </div>

            <div className="flex items-center gap-2">
              <div className="text-xs text-muted-foreground">
                {drawerIndex + 1}/{drawerImages.length}
              </div>
              <button
                onClick={() => setDrawerIndex((i) => Math.max(0, i - 1))}
                disabled={drawerIndex === 0}
                aria-label="previous"
                className="p-1 rounded hover:bg-gray-100 dark:hover:bg-gray-800"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              <button
                onClick={() =>
                  setDrawerIndex((i) => Math.min(drawerImages.length - 1, i + 1))
                }
                disabled={drawerIndex >= drawerImages.length - 1}
                aria-label="next"
                className="p-1 rounded hover:bg-gray-100 dark:hover:bg-gray-800"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-auto p-4">
            <div className="w-full flex items-center justify-center">
              <img
                src={drawerImages[drawerIndex]}
                alt={`bom-image-${drawerIndex}`}
                className="max-h-[60vh] object-contain rounded-md shadow"
                onError={(e) => {
                  e.currentTarget.src =
                    "https://placehold.co/600x400/e2e8f0/7b7b7b?text=No+Image";
                }}
              />
            </div>

            {/* thumbnails */}
            {drawerImages.length > 1 && (
              <div className="mt-4 grid grid-cols-6 gap-2">
                {drawerImages.map((src, i) => (
                  <button
                    key={src + i}
                    onClick={() => setDrawerIndex(i)}
                    className={`w-full h-14 rounded overflow-hidden border ${
                      i === drawerIndex ? "ring-2 ring-offset-1 ring-primary" : ""
                    }`}
                  >
                    <img
                      src={src}
                      alt={`thumb-${i}`}
                      className="w-full h-full object-cover"
                      onError={(e) => {
                        e.currentTarget.src =
                          "https://placehold.co/100x80/e2e8f0/7b7b7b?text=N/A";
                      }}
                    />
                  </button>
                ))}
              </div>
            )}

            {/* small meta */}
            <div className="mt-4 text-sm text-muted-foreground">
              Tip: Use arrow keys or the left/right buttons to navigate. Close with
              ESC.
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
