"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { PurchaseOrderRemark } from "@/middleware/models/procurement/Opr"; // your type
import { OpenPurchaseOrderService } from "@/middleware/services/procurement/OpenPurchaseOrderService"; 

type RemarksFormProps = {
  order_number: string;
  item_name: string;
  onAdded?: (remark: PurchaseOrderRemark) => void; // callback to update parent list
};

export function RemarksForm({ order_number, item_name, onAdded }: RemarksFormProps) {
  const [remarks, setRemarks] = useState<string[]>([""]);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const addRemarkField = () => setRemarks([...remarks, ""]);
  const updateRemark = (index: number, value: string) => {
    const newRemarks = [...remarks];
    newRemarks[index] = value;
    setRemarks(newRemarks);
  };
  const removeRemark = (index: number) => {
    setRemarks(remarks.filter((_, i) => i !== index));
  };

  const handleSubmit = async () => {
    try {
      setIsSubmitting(true);
      for (const r of remarks.filter((x) => x.trim() !== "")) {
        const newRemark = await OpenPurchaseOrderService.postRemarks({
          order_number,
          item_name,
          remark: r,
        });
        onAdded?.(newRemark);
      }
      toast.success("Remarks added successfully!");
      setRemarks([""]);
    } catch (err: any) {
      console.error(err);
      toast.error("Failed to add remarks");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-3">
      <h3 className="text-lg font-medium">Add Remarks</h3>
      {remarks.map((remark, index) => (
        <div key={index} className="flex items-center gap-2">
          <Input
            value={remark}
            onChange={(e) => updateRemark(index, e.target.value)}
            placeholder={`Remark ${index + 1}`}
          />
          {index > 0 && (
            <Button variant="destructive" onClick={() => removeRemark(index)}>
              ✕
            </Button>
          )}
        </div>
      ))}

      <div className="flex gap-2">
        <Button type="button" variant="outline" onClick={addRemarkField}>
          + Add Remark
        </Button>
        <Button type="button" onClick={handleSubmit} disabled={isSubmitting}>
          {isSubmitting ? "Saving..." : "Save Remarks"}
        </Button>
      </div>
    </div>
  );
}
