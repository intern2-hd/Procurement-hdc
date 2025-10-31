"use client";

import React, { useEffect, useState } from "react";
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
import { Product } from "@/middleware";

interface SkuQty {
  sku_id: number;
  qty: number;
}

interface SkuQtyEditorProps {
  open: boolean;
  onClose: () => void;
  allSkus: Product[];
  initialValues?: SkuQty[];
  onSave: (values: SkuQty[]) => void;
}

export default function SkuQtyEditor({
  open,
  onClose,
  allSkus,
  initialValues = [],
  onSave,
}: SkuQtyEditorProps) {
  const [items, setItems] = useState<SkuQty[]>(initialValues.map(item => ({...item})));
    const [openRow, setOpenRow] = useState<number | null>(null);

    // 🌟 Improvement 1: Sync local state with initialValues when dialog opens
    useEffect(() => {
        if (open) {
            // Ensure deep copy to prevent mutating props
            setItems(initialValues.map(item => ({...item})));
        }
    }, [open, initialValues]);


    const addRow = () => {
        const defaultSkuId = allSkus.length > 0 ? allSkus[0].id : 0;
        
        // Use 0 if allSkus is empty, but generally, we want the user to select one.
        // It's better to start with an explicit 0 (or a placeholder) if we have no default.
        setItems([...items, { sku_id: defaultSkuId || 0, qty: 1 }]); 
    };

    const updateRow = (index: number, field: keyof SkuQty, value: any) => {
        const updated = [...items];
        updated[index] = { ...updated[index], [field]: value };
        setItems(updated);
    };

    const removeRow = (index: number) =>
        setItems(items.filter((_, i) => i !== index));

    const handleSave = () => {
        // 🌟 Improvement 3: Filter out items with quantity 0 or unselected SKUs (sku_id = 0)
        const validItems = items.filter(item => 
            item.qty > 0 && item.sku_id > 0
        );
        
        onSave(validItems);
        onClose();
    };

    const handleCancel = () => {
        // Reset the state to the synchronized initial values upon cancel
        setItems(initialValues.map(item => ({...item}))); 
        onClose(); 
    };

    const getSkuLabel = (id: number) => {
        // 🌟 Improvement 2: Clear label for unselected or invalid SKUs
        if (!id || id === 0) {
            return "Select a SKU...";
        }
        const sku = allSkus.find((s) => s.id === id);
        return sku ? `${sku.sku} (${sku.unit_of_measure})` : `Unknown SKU #${id}`;
    };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="bg-white text-gray-900 dark:bg-gray-900 dark:text-white max-w-2xl">
        <DialogTitle>Edit SKU / Qty</DialogTitle>

        <div className="space-y-4">
          {items.map((item, index) => (
            <div key={index} className="flex items-center space-x-4">
              {/* Searchable SKU Combobox */}
              <Popover
                open={openRow === index}
                onOpenChange={(isOpen) => setOpenRow(isOpen ? index : null)}
              >
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    role="combobox"
                    aria-expanded={openRow === index}
                    className="w-56 justify-between bg-white text-gray-900 border-gray-300 dark:bg-gray-800 dark:text-white dark:border-gray-700"
                  >
                    {getSkuLabel(item.sku_id)}
                    <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-56 p-0 bg-gray-800 text-white border-gray-700">
                  <Command>
                    <CommandInput placeholder="Search SKU..." />
                    <CommandList>
                      <CommandEmpty>No SKU found.</CommandEmpty>
                      <CommandGroup>
                        {allSkus.map((sku) => (
                          <CommandItem
                            key={sku.id}
                            value={sku.sku}
                            onSelect={() => {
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
                            {sku.sku} ({sku.unit_of_measure})
                          </CommandItem>
                        ))}
                      </CommandGroup>
                    </CommandList>
                  </Command>
                </PopoverContent>
              </Popover>

              {/* Quantity with + / – controls */}
              {/* Quantity with + / – controls */}
              <div className="flex items-center space-x-2">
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
                  value={item.qty === 0 ? "" : item.qty} // ✅ show empty when editing
                  onChange={(e) => {
                    const val = e.target.value;
                    // Allow blank input while typing
                    if (val === "") {
                      updateRow(index, "qty", 0);
                    } else {
                      const num = Number(val);
                      if (!isNaN(num)) updateRow(index, "qty", num);
                    }
                  }}
                  onBlur={(e) => {
                    // ✅ enforce min=1 only after leaving the field
                    const num = Number(e.target.value);
                    updateRow(index, "qty", num < 1 || isNaN(num) ? 1 : num);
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

              {/* Remove Button */}
              <Button
                variant="destructive"
                size="sm"
                onClick={() => removeRow(index)}
              >
                Remove
              </Button>
            </div>
          ))}

          <Button onClick={addRow} variant="outline" className="w-full">
            + Add SKU
          </Button>
        </div>

        <DialogFooter className="mt-6">
          <Button variant="outline" onClick={handleCancel}>
            Cancel
          </Button>
          <Button onClick={handleSave}>Save</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
