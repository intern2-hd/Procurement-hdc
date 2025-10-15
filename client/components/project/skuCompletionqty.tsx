"use client";
import React, { useState, useEffect, useMemo } from "react";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Check, ChevronsUpDown, Plus, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { Product } from "@/middleware";
import { ScrollArea } from "@/components/ui/scroll-area";

interface SkuCompletionQty {
  sku_id: number;
  qty: number;
}

interface SkuCompletionQtyEditorProps {
  open: boolean;
  onClose: () => void;
  allSkus: Product[];
  initialValues?: SkuCompletionQty[];
  onSave: (values: SkuCompletionQty[]) => void;
  dialogTitle?: string;
}

export default function SKUCompletionQtyEditor({
  open,
  onClose,
  allSkus,
  initialValues = [],
  onSave,
  dialogTitle = "Edit Completion Quantities",
}: SkuCompletionQtyEditorProps) {
  const [skuList, setSkuList] = useState<SkuCompletionQty[]>([]);

  // --- Reset when dialog opens ---
  useEffect(() => {
    const cleaned = initialValues.filter(
      (i) => i.sku_id && i.qty !== undefined && i.qty !== null
    );
    setSkuList(cleaned.length ? cleaned : [{ sku_id: 0, qty: 0 }]);
  }, [initialValues, open]);

  // --- Helpers ---
  const findSku = (id: number) => allSkus.find((sku) => sku.id === id);

  const skuOptions = useMemo(
    () =>
      allSkus.map((s) => ({
        value: s.id,
        label: `${s.sku} (${s.unit_of_measure})`,
        search: `${s.sku} ${s.unit_of_measure} ${s.id}`.toLowerCase(),
      })),
    [allSkus]
  );

  // --- Handlers ---
  const handleAdd = () => setSkuList((p) => [...p, { sku_id: 0, qty: 0 }]);
  const handleRemove = (i: number) =>
    setSkuList((p) => p.filter((_, idx) => idx !== i));

  const handleChange = (
    i: number,
    field: keyof SkuCompletionQty,
    value: number | string
  ) => {
    setSkuList((p) =>
      p.map((item, idx) =>
        idx === i
          ? { ...item, [field]: field === "qty" ? Number(value) || 0 : value }
          : item
      )
    );
  };

  const handleSave = () => {
    const valid = skuList.filter((i) => i.sku_id > 0 && i.qty > 0);
    onSave(valid);
    onClose();
  };

  // --- Subcomponent: SKU Selector ---
  const SkuSelector = React.memo(
    ({
      value,
      onChange,
    }: {
      value: number;
      onChange: (id: number) => void;
    }) => {
      const [openPop, setOpenPop] = useState(false);
      const [search, setSearch] = useState("");
      const selected = findSku(value);

      return (
        <Popover open={openPop} onOpenChange={setOpenPop}>
          <PopoverTrigger asChild>
            <Button
              variant="outline"
              className="w-full justify-between dark:bg-gray-800 dark:text-gray-200"
            >
              {selected
                ? `${selected.sku} (${selected.unit_of_measure})`
                : "Select SKU..."}
              <ChevronsUpDown className="ml-2 h-4 w-4 opacity-50" />
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-[300px] p-0 dark:bg-gray-800 dark:border-gray-700">
            <Input
              placeholder="Search SKU..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="mb-2 dark:bg-gray-900 dark:border-gray-700 dark:text-gray-100"
            />
            <ScrollArea className="h-40">
              {skuOptions
                .filter((opt) => opt.search.includes(search.toLowerCase()))
                .map((sku) => (
                  <div
                    key={sku.value}
                    onClick={() => {
                      onChange(sku.value);
                      setOpenPop(false);
                    }}
                    className={cn(
                      "flex items-center p-2 text-sm cursor-pointer rounded transition-colors",
                      "hover:bg-gray-100 dark:hover:bg-gray-700",
                      value === sku.value
                        ? "bg-gray-200 dark:bg-gray-700/80 font-medium"
                        : ""
                    )}
                  >
                    <Check
                      className={cn(
                        "mr-2 h-4 w-4 transition-opacity",
                        value === sku.value ? "opacity-100" : "opacity-0"
                      )}
                    />
                    {sku.label}
                  </div>
                ))}
            </ScrollArea>
          </PopoverContent>
        </Popover>
      );
    }
  );
  SkuSelector.displayName = "SkuSelector";

  // --- Render ---
  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="sm:max-w-[550px] bg-white dark:bg-gray-900 border border-gray-700 shadow-xl rounded-xl">
        <DialogTitle className="text-xl font-bold text-gray-900 dark:text-white mb-2">
          {dialogTitle}
        </DialogTitle>

        {/* Table Header */}
        <div className="grid grid-cols-12 gap-2 font-semibold text-gray-600 dark:text-gray-400 border-b pb-2 mb-3 dark:border-gray-700">
          <div className="col-span-8">SKU / UOM</div>
          <div className="col-span-3">Qty Completed</div>
          <div className="col-span-1 text-center">Action</div>
        </div>

        {/* SKU List */}
        <ScrollArea className="h-[250px] pr-2">
          {skuList.map((item, i) => (
            <div
              key={i}
              className="grid grid-cols-12 gap-2 items-center mb-3 transition-all hover:bg-gray-50 dark:hover:bg-gray-800/50 rounded-md p-1"
            >
              <div className="col-span-8">
                <SkuSelector
                  value={item.sku_id}
                  onChange={(id) => handleChange(i, "sku_id", id)}
                />
              </div>

              <div className="col-span-3">
                <Input
                  type="number"
                  
                  value={item.qty}
                  onChange={(e) => handleChange(i, "qty", e.target.value)}
                  className="dark:bg-gray-800 dark:border-gray-700 dark:text-white"
                />
              </div>

              <div className="col-span-1 flex justify-center">
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => handleRemove(i)}
                  className="text-red-500 hover:text-red-600"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            </div>
          ))}
        </ScrollArea>

        {/* Add Row */}
        <div className="mt-4 border-t pt-4 dark:border-gray-700">
          <Button
            variant="outline"
            onClick={handleAdd}
            className="w-full border-dashed dark:border-gray-600 hover:bg-gray-100 dark:hover:bg-gray-800"
          >
            <Plus className="mr-2 h-4 w-4" /> Add SKU
          </Button>
        </div>

        {/* Footer */}
        <DialogFooter className="pt-4">
          <Button
            variant="secondary"
            onClick={onClose}
            className="dark:bg-gray-700 dark:hover:bg-gray-600 dark:text-white"
          >
            Cancel
          </Button>
          <Button
            onClick={handleSave}
            className="bg-purple-600 hover:bg-purple-700 dark:bg-purple-700 dark:hover:bg-purple-600"
          >
            Save Quantities
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
