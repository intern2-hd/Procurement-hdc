"use client";

import { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Loader2, PlusCircle, AlertCircle, CalendarRange } from "lucide-react";
import { toast } from "sonner";
import { ManufacturingPlanService } from "@/middleware/services/mfg_plan/mfg_plan_services";

export default function CreateDailyBatchDialog({ isOpen, onClose, item, planId, onRefresh }) {
  const [qty, setQty] = useState(item?.remaining_qty || 0);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async () => {
    if (qty <= 0) {
        toast.error("Please enter a valid quantity");
        return;
    }
    if (qty > item.remaining_qty) {
      toast.error(`Exceeds monthly plan. Max available: ${item.remaining_qty}`);
      return;
    }

    try {
      setIsSubmitting(true);
      await ManufacturingPlanService.createDailyProductionBatch({
        plan_id: planId,
        sku_id: item.sku_id,
        batch_qty: qty
      });
      toast.success("Daily production task assigned!");
      onRefresh();
      onClose();
    } catch (error) {
      toast.error(error.message || "Failed to create daily task");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="sm:max-w-[400px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-indigo-600">
            <CalendarRange className="h-5 w-5" />
            Create Daily Production Task
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-4">
          <div className="flex items-center gap-3 bg-slate-50 p-3 rounded-lg border border-slate-100">
            <img src={item?.image_url} className="h-12 w-12 rounded border bg-white object-cover" alt="" />
            <div className="flex flex-col">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">{item?.sku_code}</span>
              <span className="text-sm font-semibold text-slate-700 line-clamp-1">{item?.product_name}</span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="p-2 rounded bg-indigo-50/50 border border-indigo-100 flex flex-col">
               <span className="text-[9px] text-indigo-400 font-bold uppercase">Monthly Target</span>
               <span className="text-sm font-black text-indigo-700">{item?.adjusted_qty}</span>
            </div>
            <div className="p-2 rounded bg-slate-50 border border-slate-100 flex flex-col">
               <span className="text-[9px] text-slate-400 font-bold uppercase">Available to Batch</span>
               <span className="text-sm font-black text-slate-600">{item?.remaining_qty}</span>
            </div>
          </div>

          <div className="space-y-2 pt-2">
            <Label htmlFor="batch_qty" className="text-xs font-bold text-slate-500 uppercase">Quantity for Today</Label>
            <div className="relative">
                <Input
                id="batch_qty"
                type="number"
                autoFocus
                value={qty}
                onChange={(e) => setQty(Number(e.target.value))}
                className={`text-lg font-bold h-12 ${qty > item.remaining_qty ? 'border-red-500 focus-visible:ring-red-500' : ''}`}
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-300">Units</span>
            </div>
            {qty > item.remaining_qty && (
              <p className="text-[10px] text-red-500 flex items-center gap-1 mt-1">
                <AlertCircle className="h-3 w-3" /> Quantity cannot exceed remaining plan units.
              </p>
            )}
          </div>
        </div>

        <DialogFooter className="gap-2 sm:gap-0">
          <Button variant="ghost" onClick={onClose} disabled={isSubmitting}>Cancel</Button>
          <Button 
            onClick={handleSubmit} 
            disabled={isSubmitting || qty <= 0 || qty > item.remaining_qty}
            className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold"
          >
            {isSubmitting ? <Loader2 className="animate-spin h-4 w-4 mr-2" /> : <PlusCircle className="h-4 w-4 mr-2" />}
            Confirm Production Task
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}