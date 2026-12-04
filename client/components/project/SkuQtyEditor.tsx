// SkuQtyEditor.tsx
"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Check, ChevronsUpDown, Minus, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "sonner"; // adjust if you use another toast lib
import * as XLSX from "xlsx";

import type { Product } from "@/middleware";
import { set } from "date-fns";

import { useVirtualizer } from "@tanstack/react-virtual";

import { useGlobalCapacity } from "../ui/GlobalSkusCapacity";
import CommitmentDetailDialog from "../project/CommitmentDetailDialog";

interface SkuQty {
  sku_id: number;
  qty: number;
}

interface SkuQtyEditorProps {
  open: boolean;
  onClose: () => void;
  allSkus: Product[]; // product must have { id, sku, unit_of_measure, image_url } at least
  initialValues?: SkuQty[];
  onSave: (values: SkuQty[]) => void;
  errorMessage?: string;
}

interface SkuCapacityIndicatorProps {
  skuId: number;
  getSkuCapacity: (skuId: number) => {
    net_available_capacity: number;
    available_stock: number;
    total_completed: number;
    total_requested: number;

    commitments_detail: any[];
  } | null;
  isCapacityLoading: boolean;
  // 💡 MISSING: ADD THIS CLICK HANDLER PROP
  onClick: (skuId: number) => void;
}

const SkuCapacityIndicator: React.FC<SkuCapacityIndicatorProps> = ({
  skuId,
  getSkuCapacity,
  isCapacityLoading,
  onClick,
}) => {
  if (skuId === 0) return null;

  if (isCapacityLoading) {
    return (
      <Button variant="ghost" size="sm" className="w-40 h-9 text-xs" disabled>
        Loading details...
      </Button>
    );
  }

  const data = getSkuCapacity(skuId);
  if (!data) return null;

  const capacity = data.net_available_capacity;
  const hasCommitments =
    data.commitments_detail && data.commitments_detail.length > 0;

  let buttonText = "View Commitments";
  let buttonVariant: "outline" | "destructive" = "outline";

  if (capacity < 0) {
    buttonText = "Overcommitted!";
    buttonVariant = "destructive";
  } else if (!hasCommitments) {
    // If there are no open commitments, disable the button and show relevant text.
    return (
      <Button
        variant="outline"
        size="sm"
        className="w-40 h-9 text-xs opacity-60"
        disabled
      >
        No Open Commitments
      </Button>
    );
  }

  // Button is enabled if there are commitments, regardless of capacity being positive/negative.
  return (
    <Button
      variant={buttonVariant}
      size="sm"
      className="w-40 h-9 text-xs"
      onClick={() => onClick(skuId)} // Triggers the dialog logic
    >
      {buttonText}
    </Button>
  );
};

export default function SkuQtyEditor({
  open,
  onClose,
  allSkus,
  initialValues = [],
  onSave,
  errorMessage,
}: SkuQtyEditorProps) {
  const [items, setItems] = useState<SkuQty[]>(
    initialValues.map((item) => ({ ...item })),
  );
  const [openRow, setOpenRow] = useState<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [bulkLoading, setBulkLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const parentRef = useRef<HTMLDivElement>(null);

  const { getSkuCapacity, isLoading: isCapacityLoading } = useGlobalCapacity();

  const [detailDialogOpen, setDetailDialogOpen] = useState(false);
  const [currentSkuDetails, setCurrentSkuDetails] = useState<{
    skuName: string;
    // This will store the ENTIRE capacity object for the SKU
    capacityData: {
      net_available_capacity: number;
      available_stock: number;
      total_completed: number;
      total_requested: number;
      commitments_detail: any[];
    } | null;
  } | null>(null);

  const handleOpenDetails = (skuId: number) => {
    const capacityData = getSkuCapacity(skuId);
    if (
      capacityData &&
      capacityData.commitments_detail &&
      capacityData.commitments_detail.length > 0
    ) {
      const skuLabel = getSkuLabel(skuId);

      setCurrentSkuDetails({
        skuName: skuLabel.split("(")[0].trim(), // Get just the SKU code, removing (UOM)
        capacityData: capacityData,
      });
      setDetailDialogOpen(true);
    } else {
      toast.info("No open commitments for this SKU.");
    }
  };

  const [search, setSearch] = useState("");

  const filteredSkus = useMemo(() => {
    if (!allSkus) return [];
    if (!search) return allSkus;
    return allSkus.filter((x) =>
      x.sku.toLowerCase().includes(search.toLowerCase()),
    );
  }, [search, allSkus]);

  const rowVirtualizer = useVirtualizer({
    count: filteredSkus.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => 36,
  });

  // this is the missing piece
  useEffect(() => {
    rowVirtualizer.measure(); // <-- this fixes white screen on first open
  }, [filteredSkus, rowVirtualizer]);

  // sync with initialValues whenever dialog opens
  useEffect(() => {
    if (open) {
      setItems(initialValues.map((item) => ({ ...item })));
    }
  }, [open, initialValues]);

  const addRow = () => {
    setItems([...items, { sku_id: 0, qty: 1 }]);
  };

  const updateRow = (index: number, field: keyof SkuQty, value: any) => {
    if (
      field === "sku_id" &&
      value > 0 &&
      items.some((it, idx) => idx !== index && it.sku_id === value)
    ) {
      const dup = allSkus.find((s) => s.id === value);
      toast.error(`SKU "${dup?.sku || value}" is already added.`);
      return;
    }
    const updated = [...items];
    updated[index] = { ...updated[index], [field]: value };
    setItems(updated);
  };

  const removeRow = (index: number) =>
    setItems(items.filter((_, i) => i !== index));

  const handleSave = async () => {
    const validItems = items.filter((i) => i.qty > 0 && i.sku_id > 0);

    if (validItems.length === 0) {
      toast.error("No valid SKUs to save.");
      return;
    }

    const seenIds = new Set<number>();
    const dupNames: string[] = [];
    for (const it of validItems) {
      if (seenIds.has(it.sku_id)) {
        const prod = allSkus.find((s) => s.id === it.sku_id);
        dupNames.push(prod?.sku || `SKU#${it.sku_id}`);
      } else {
        seenIds.add(it.sku_id);
      }
    }
    if (dupNames.length > 0) {
      toast.error(
        `Duplicate SKUs found (${Array.from(new Set(dupNames)).join(", ")}). Please remove duplicates before saving.`,
      );
      return;
    }

    setSaving(true);
    try {
      const success = await onSave(validItems); // ⬅ expect TRUE if saved, FALSE if error

      if (success) {
        onClose(); // ⬅ ONLY CLOSE IF SUCCESS
      }
    } finally {
      setSaving(false);
    }
  };

  const handleCancel = () => {
    setItems(initialValues.map((item) => ({ ...item })));
    onClose();
  };

  const getSkuLabel = (id: number) => {
    if (!id || id === 0) {
      return "Select a SKU...";
    }
    const sku = allSkus.find((s) => s.id === id);
    return sku
      ? `${sku.sku}${sku.unit_of_measure ? ` (${sku.unit_of_measure})` : ""}`
      : `Unknown SKU #${id}`;
  };

  // -------- FILE PARSING (xlsx/csv) ----------
  // Expect headers: sku, qty (case-insensitive)
  // Behavior: append parsed rows to items; skip unknown skus and invalid qty; show toast for skipped rows
  const handleBulkFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setBulkLoading(true);

    try {
      const buffer = await file.arrayBuffer();
      const wb = XLSX.read(buffer, { type: "array" });
      const firstSheetName = wb.SheetNames[0];
      const ws = wb.Sheets[firstSheetName];
      const rawJson = XLSX.utils.sheet_to_json<Record<string, any>>(ws, {
        defval: "",
        raw: false,
      });

      if (!rawJson || rawJson.length === 0) {
        toast.error("Uploaded file is empty or invalid.");
        return;
      }

      let addedCount = 0;
      const skippedRows: number[] = [];
      const duplicateSkus: string[] = [];
      const existingSkuIds = new Set(
        items.filter((it) => it.sku_id > 0).map((it) => it.sku_id),
      );
      const newRows: SkuQty[] = [];

      for (let i = 0; i < rawJson.length; i++) {
        const row = rawJson[i];

        const lowerKeys = Object.keys(row).reduce<Record<string, any>>((acc, k) => {
          acc[k.toLowerCase().trim()] = row[k];
          return acc;
        }, {});

        const skuKey = Object.keys(lowerKeys).find((k) =>
          ["sku", "sku code", "skucode", "sku_id", "product_sku", "item"].includes(
            k,
          ),
        );

        const qtyKey = Object.keys(lowerKeys).find((k) =>
          ["qty", "quantity", "qnty", "qty required", "required qty"].includes(k),
        );

        const skuTextRaw = skuKey ? lowerKeys[skuKey] : null;
        const qtyRaw = qtyKey ? lowerKeys[qtyKey] : null;

        if (!skuTextRaw || !qtyRaw) {
          skippedRows.push(i + 2);
          continue;
        }

        const skuText = String(skuTextRaw).trim();
        const qtyNum = Number(String(qtyRaw).trim());

        if (!skuText || Number.isNaN(qtyNum) || qtyNum <= 0) {
          skippedRows.push(i + 2);
          continue;
        }

        const product = allSkus.find(
          (p) => (p.sku || "").trim().toLowerCase() === skuText.toLowerCase(),
        );
        if (!product || product.id === undefined) {
          skippedRows.push(i + 2);
          continue;
        }

        if (existingSkuIds.has(product.id)) {
          duplicateSkus.push(product.sku || skuText);
          continue;
        }

        existingSkuIds.add(product.id);
        addedCount++;
        newRows.push({ sku_id: product.id, qty: Math.floor(qtyNum) });
      }

      if (newRows.length > 0) {
        setItems((prev) => [...prev, ...newRows]);
      }

      if (addedCount > 0) toast.success(`${addedCount} rows added.`);

      if (duplicateSkus.length > 0) {
        toast.warning(
          `${duplicateSkus.length} duplicate SKU(s) skipped: ${duplicateSkus.slice(0, 5).join(", ")}${duplicateSkus.length > 5 ? "..." : ""}`,
        );
      }

      if (skippedRows.length > 0) {
        toast.warning(
          `${skippedRows.length} rows ignored (Row numbers: ${skippedRows.join(
            ", ",
          )})`,
        );
      }

      if (fileInputRef.current) fileInputRef.current.value = "";
    } catch (err) {
      console.error(err);
      toast.error("Failed parsing file. Check sku and qty headers.");
      if (fileInputRef.current) fileInputRef.current.value = "";
    } finally {
      setBulkLoading(false);
    }
  };

  const totalSkuCount = useMemo(() => items.length, [items]);

  const totalQty = useMemo(() => {
    return items.reduce((acc, item) => acc + (Number(item.qty) || 0), 0);
  }, [items]);

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="bg-white text-gray-900 dark:bg-gray-900 dark:text-white max-w-3xl">
        <DialogTitle className="mb-2">Edit SKU / Qty</DialogTitle>
        {errorMessage && (
          <div className="mb-4 p-3 bg-red-50 border border-red-200 text-red-700 rounded-md">
            {(() => {
              try {
                // Try to parse the error as our structured JSON
                const parsed = JSON.parse(errorMessage);
                if (parsed.invalid_skus) {
                  return (
                    <div>
                      <p className="font-bold mb-1">{parsed.message}</p>
                      <ul className="space-y-2 mt-2">
                        {parsed.invalid_skus.map((err: any, idx: number) => (
                          <li
                            key={idx}
                            className="text-sm bg-white p-2 rounded border border-red-100"
                          >
                            <span className="font-semibold text-red-800">
                              {err.sku}:
                            </span>
                            <div className="ml-2 text-xs">
                              {/* This handles both Blinkit "missing fields" and Production "reasons" */}
                              {(err.reasons || err["missing fields"])?.map(
                                (r: string, i: number) => (
                                  <div key={i} className="flex items-center gap-1">
                                    <span className="text-red-500">•</span> {r}
                                  </div>
                                ),
                              )}
                            </div>
                          </li>
                        ))}
                      </ul>
                    </div>
                  );
                }
              } catch (e) {
                // If it's not JSON, just show the plain string
                return <p className="text-sm font-medium">{errorMessage}</p>;
              }
            })()}
          </div>
        )}

        <div className="space-y-4 max-h-[60vh] overflow-y-auto pr-2">
          {items.length === 0 && (
            <div className="text-sm text-gray-500 dark:text-gray-400">
              No SKUs added yet. Use <strong>+ Add SKU</strong> or use{" "}
              <strong>Bulk Upload</strong>.
            </div>
          )}

          {items.map((item, index) => (
            <div
              key={index}
              className="flex items-center gap-3 p-2 rounded-md hover:bg-gray-50 dark:hover:bg-gray-800 transition"
            >
              {/* SKU selector popover */}
              <Popover
                open={openRow === index}
                onOpenChange={(isOpen) => setOpenRow(isOpen ? index : null)}
              >
                <PopoverTrigger asChild>
                  <button
                    className="flex items-center gap-2 w-64 text-left px-3 py-2 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-md"
                    aria-haspopup="listbox"
                    aria-expanded={openRow === index}
                  >
                    <div className="flex-1">
                      <div className="text-sm font-medium">
                        {getSkuLabel(item.sku_id)}
                      </div>
                    </div>

                    <ChevronsUpDown className="h-4 w-4 opacity-60" />
                  </button>
                </PopoverTrigger>

                <PopoverContent className="w-72 p-0">
                  <Command shouldFilter={false}>
                    {" "}
                    {/* important - disable command internal filter */}
                    <CommandInput
                      placeholder="Search SKU..."
                      value={search}
                      onValueChange={setSearch}
                    />
                    <div ref={parentRef} style={{ height: 300, overflow: "auto" }}>
                      <div
                        style={{
                          height: rowVirtualizer.getTotalSize(),
                          position: "relative",
                        }}
                      >
                        {rowVirtualizer.getVirtualItems().map((v) => {
                          const sku = filteredSkus[v.index]; // IMPORTANT: create filteredSkus from search and allSkus
                          const isAlreadyAdded =
                            sku.id !== item.sku_id &&
                            items.some((it, idx) => idx !== index && it.sku_id === sku.id);
                          return (
                            <div
                              key={sku.id}
                              style={{
                                position: "absolute",
                                top: 0,
                                left: 0,
                                width: "100%",
                                transform: `translateY(${v.start}px)`,
                              }}
                            >
                              <CommandItem
                                value={sku.sku}
                                disabled={isAlreadyAdded}
                                className={cn(
                                  isAlreadyAdded && "opacity-50 cursor-not-allowed",
                                )}
                                onSelect={() => {
                                  if (isAlreadyAdded) {
                                    toast.error(`SKU "${sku.sku}" is already added.`);
                                    return;
                                  }
                                  updateRow(index, "sku_id", sku.id);
                                  setOpenRow(null);
                                }}
                              >
                                <Check
                                  className={cn(
                                    "mr-2 h-4 w-4",
                                    sku.id === item.sku_id
                                      ? "opacity-100"
                                      : "opacity-0",
                                  )}
                                />
                                <span className="flex-1 truncate">{sku.sku}</span>
                                {isAlreadyAdded && (
                                  <span className="ml-2 text-[10px] text-gray-400">
                                    (Added)
                                  </span>
                                )}
                              </CommandItem>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </Command>
                </PopoverContent>
              </Popover>

              <SkuCapacityIndicator
                skuId={item.sku_id}
                getSkuCapacity={getSkuCapacity}
                isCapacityLoading={isCapacityLoading}
                onClick={handleOpenDetails}
              />

              {/* Qty controls */}
              <div className="flex items-center gap-2">
                <Button
                  size="icon"
                  variant="outline"
                  className="h-8 w-8"
                  onClick={() => updateRow(index, "qty", Math.max(1, item.qty - 1))}
                >
                  <Minus className="h-4 w-4" />
                </Button>

                <Input
                  type="number"
                  min={1}
                  value={item.qty === 0 ? "" : item.qty}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val === "") {
                      updateRow(index, "qty", 0);
                    } else {
                      const num = Number(val);
                      if (!Number.isNaN(num)) updateRow(index, "qty", num);
                    }
                  }}
                  onBlur={(e) => {
                    const num = Number(e.target.value);
                    updateRow(index, "qty", num < 1 || Number.isNaN(num) ? 1 : num);
                  }}
                  className="w-20 text-center"
                />

                <Button
                  size="icon"
                  variant="outline"
                  className="h-8 w-8"
                  onClick={() => updateRow(index, "qty", item.qty + 1)}
                >
                  <Plus className="h-4 w-4" />
                </Button>
              </div>

              <div className="flex-1" />

              <Button
                variant="destructive"
                size="sm"
                onClick={() => removeRow(index)}
              >
                Remove
              </Button>
            </div>
          ))}

          <div className="flex gap-2">
            <Button onClick={addRow} variant="outline" className="flex-1">
              + Add SKU
            </Button>

            {/* Bulk upload */}
            <div className="flex items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={handleBulkFile}
                className="hidden"
                id="sku-bulk-file"
              />
              <label htmlFor="sku-bulk-file" className="block">
                <Button
                  onClick={() => fileInputRef.current?.click()}
                  variant="ghost"
                  className="px-3"
                  disabled={bulkLoading}
                >
                  {bulkLoading ? "Uploading..." : "Upload file"}
                </Button>
              </label>
            </div>
          </div>

          <div className="text-xs text-gray-500 dark:text-gray-400">
            File format: <strong>sku</strong> (string) and <strong>qty</strong>{" "}
            (number) columns required. Rows with unknown SKUs or invalid qty will be
            ignored and reported.
          </div>
        </div>

        <div className="flex justify-end text-sm font-medium mt-4 pr-2">
          <div className="text-right">
            <div>
              Total SKUs Added: <strong>{totalSkuCount}</strong>
            </div>

            <div>
              Total Qty: <strong>{totalQty}</strong>
            </div>
          </div>
        </div>

        <DialogFooter className="mt-4 flex gap-2">
          <Button variant="outline" onClick={handleCancel}>
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={saving || bulkLoading}>
            {saving ? "Saving..." : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>

      {currentSkuDetails && currentSkuDetails.capacityData && (
        <CommitmentDetailDialog
          open={detailDialogOpen}
          onClose={() => setDetailDialogOpen(false)}
          skuName={currentSkuDetails.skuName}
          fullCapacityData={currentSkuDetails.capacityData}
          data={currentSkuDetails.capacityData.commitments_detail} // Still pass commitments for convenience
        />
      )}
    </Dialog>
  );
}
