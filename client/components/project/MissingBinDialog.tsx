"use client";

import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Loader2 } from "lucide-react";

export interface MissingBinSku {
  sku_id: number;
  sku: string;
  name?: string | null;
}

interface MissingBinDialogProps {
  open: boolean;
  onClose: () => void;
  skus: MissingBinSku[];
  values: Record<number, string>;
  onChange: (skuId: number, value: string) => void;
  isSubmitting: boolean;
  onSubmit: () => void;
}

export default function MissingBinDialog({
  open,
  onClose,
  skus,
  values,
  onChange,
  isSubmitting,
  onSubmit,
}: MissingBinDialogProps) {
  const allFilled = skus.every((s) => (values[s.sku_id] || "").trim().length > 0);

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (!v && !isSubmitting) onClose();
      }}
    >
      <DialogContent className="z-[100] bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl shadow-2xl max-w-md">
        <DialogTitle className="text-lg font-semibold text-gray-900 dark:text-gray-100">
          Missing Bin Locations
        </DialogTitle>
        <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
          The following components don't have a bin location set yet. Enter one for
          each to continue — this will also update the product's bin, then generate
          the sheet and send all notifications.
        </p>

        <div className="max-h-72 overflow-y-auto mt-3 space-y-3 pr-1">
          {skus.map((s) => (
            <div key={s.sku_id} className="flex items-center gap-3">
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-gray-900 dark:text-white truncate">
                  {s.sku}
                </p>
                {s.name && (
                  <p className="text-xs text-gray-500 truncate">{s.name}</p>
                )}
              </div>
              <Input
                value={values[s.sku_id] || ""}
                onChange={(e) => onChange(s.sku_id, e.target.value)}
                placeholder="Bin location"
                disabled={isSubmitting}
                className="w-40"
              />
            </div>
          ))}
        </div>

        <DialogFooter className="pt-3 flex gap-2">
          <Button
            variant="outline"
            onClick={onClose}
            disabled={isSubmitting}
            className="flex-1"
          >
            Cancel
          </Button>
          <Button
            onClick={onSubmit}
            disabled={isSubmitting || !allFilled}
            className="flex-1 bg-indigo-600 hover:bg-indigo-700 text-white"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Saving &amp;
                Sending...
              </>
            ) : (
              "Save Bins & Continue"
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
