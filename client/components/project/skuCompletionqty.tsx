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
  assigned_qty?: number;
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

  useEffect(() => {
    const cleaned = initialValues.filter(
      (i) => i.sku_id && i.qty !== undefined && i.qty !== null
    );
    setSkuList(cleaned.length ? cleaned : [{ sku_id: 0, qty: 0 }]);
  }, [initialValues, open]);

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
    ?{...item,[field]: field === "qty"
      ? value === "" ? "" : Number(value)
      : value,

    }
    :item
          
      )
    );
  };

  const handleSave = () => {
    const valid = skuList.filter((i) => i.sku_id > 0 && i.qty > 0);
    onSave(valid);
    onClose();
  };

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
              className="w-full justify-between rounded-lg px-3 py-2 text-sm font-medium border-gray-300 hover:bg-gray-50 dark:bg-gray-800 dark:border-gray-700 dark:text-gray-200"
            >
              {selected
                ? `${selected.sku} (${selected.unit_of_measure})`
                : "Select SKU..."}
              <ChevronsUpDown className="ml-2 h-4 w-4 opacity-50" />
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-[340px] p-3 rounded-xl shadow-md dark:bg-gray-800 dark:border-gray-700">
            <Input
              placeholder="Search SKU..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="mb-3 dark:bg-gray-900 dark:border-gray-700 dark:text-gray-100"
            />
            <ScrollArea className="h-48">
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
                      "flex items-center p-2 text-sm cursor-pointer rounded-md transition-colors",
                      "hover:bg-gray-100 dark:hover:bg-gray-700",
                      value === sku.value
                        ? "bg-gray-200 dark:bg-gray-700 font-medium"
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

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="sm:max-w-[650px] bg-white dark:bg-gray-900 border border-gray-700 shadow-2xl rounded-2xl p-6">
        <DialogTitle className="text-2xl font-semibold text-gray-900 dark:text-white mb-6">
          {dialogTitle}
        </DialogTitle>

        {/* Table Header */}
        <div className="grid grid-cols-12 gap-3 text-sm font-semibold text-gray-500 dark:text-gray-400 border-b pb-3 mb-4 dark:border-gray-700">
          <div className="col-span-6">SKU / UOM</div>
          <div className="col-span-3 text-center">Assigned Qty</div>
          <div className="col-span-3 text-center">Qty Completed</div>
        </div>

        {/* SKU List */}
        <ScrollArea className="h-[260px] pr-1">
          {skuList.map((item, i) => (
            <div
              key={i}
              className="grid grid-cols-12 gap-3 items-center mb-4 bg-gray-50 dark:bg-gray-800/50 p-3 rounded-lg transition-all hover:shadow-md"
            >
              <div className="col-span-6">
                <SkuSelector
                  value={item.sku_id}
                  onChange={(id) => handleChange(i, "sku_id", id)}
                />
              </div>

              <div className="col-span-3 flex justify-center">
                <Input
                  type="number"
                  value={item.assigned_qty ?? ""}
                  readOnly
                  disabled
                  className="text-center rounded-lg bg-gray-100 text-gray-600 border border-gray-200 dark:bg-gray-800 dark:border-gray-700 dark:text-gray-400 cursor-not-allowed"
                />
              </div>

              <div className="col-span-3 flex items-center justify-between">
                <Input
                  type="number"
                  placeholder="Qty Done"
                  value={item.qty}
                  onChange={(e) => handleChange(i, "qty", e.target.value)}
                  className="text-center rounded-lg dark:bg-gray-800 dark:border-gray-700 dark:text-white"
                />
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => handleRemove(i)}
                  className="ml-2 text-red-500 hover:text-red-600"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            </div>
          ))}
        </ScrollArea>

        {/* Add Row */}
        <div className="mt-5">
          <Button
            variant="outline"
            onClick={handleAdd}
            className="w-full py-3 rounded-lg border-dashed border-gray-400 dark:border-gray-600 hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-200"
          >
            <Plus className="mr-2 h-5 w-5" /> Add SKU
          </Button>
        </div>

        {/* Footer */}
        <DialogFooter className="pt-6">
          <Button
            variant="secondary"
            onClick={onClose}
            className="px-6 py-2.5 rounded-lg dark:bg-gray-700 dark:hover:bg-gray-600 dark:text-white"
          >
            Cancel
          </Button>
          <Button
            onClick={handleSave}
            className="px-6 py-2.5 rounded-lg bg-purple-600 hover:bg-purple-700 dark:bg-purple-700 dark:hover:bg-purple-600"
          >
            Save Quantities
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
