"use client";

import { useState } from "react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/components/ui/hover-card";
import { Package, Hash, CheckCircle2, Edit3, Save, X, Image as ImageIcon } from "lucide-react";
import { toast } from "sonner";
import { ManufacturingPlanService } from "@/middleware/services/mfg_plan/mfg_plan_services";

export default function ManufacturingPlanDetailsView({ plan, onRefresh }) {
  const [isEditing, setIsEditing] = useState(false);
  const [editedItems, setEditedItems] = useState([]);

  // --- Logic: Enter Edit Mode ---
  const startEditing = () => {
    setEditedItems(JSON.parse(JSON.stringify(plan.items))); // Deep clone
    setIsEditing(true);
  };

  // --- Logic: Handle Qty Change & Auto-Adjust ---
  const handleQtyChange = (id: number, newRawQty: number) => {
    setEditedItems(prev => prev.map(item => {
      if (item.id === id) {
        const batchSize = item.min_batch || 1;
        const adjusted = Math.ceil(newRawQty / batchSize) * batchSize;
        return { ...item, raw_qty: newRawQty, adjusted_qty: adjusted };
      }
      return item;
    }));
  };

  const handleRemarkChange = (id: number, remark: string) => {
    setEditedItems(prev => prev.map(item => 
      item.id === id ? { ...item, remark } : item
    ));
  };

  // --- Logic: Save to Backend ---
  const handleSave = async () => {
    try {
      await ManufacturingPlanService.updatePlanItems(plan.id, {
        items: editedItems.map(i => ({
          item_id: i.id, // Primary key of the mfg_plan_item
          raw_qty: i.raw_qty,
          remark: i.remark
        }))
      });
      toast.success("Plan updated successfully");
      setIsEditing(false);
      onRefresh();
    } catch (error) {
      toast.error("Failed to update plan");
    }
  };

  return (
    <div className="space-y-6">
      {/* Action Header */}
      <div className="flex justify-end gap-2">
        {!isEditing ? (
          <Button onClick={startEditing} variant="outline" size="sm" className="gap-2">
            <Edit3 className="h-4 w-4" /> Edit Plan Quantities
          </Button>
        ) : (
          <>
            <Button onClick={() => setIsEditing(false)} variant="ghost" size="sm" className="gap-2 text-red-600">
              <X className="h-4 w-4" /> Cancel
            </Button>
            <Button onClick={handleSave} size="sm" className="gap-2 bg-green-600 hover:bg-green-700">
              <Save className="h-4 w-4" /> Save Changes
            </Button>
          </>
        )}
      </div>

      {/* Summary Cards (Keep your existing summary cards here) */}

      <div className="border rounded-lg bg-white overflow-hidden shadow-sm">
        <Table>
          <TableHeader className="bg-slate-50">
            <TableRow>
              <TableHead className="w-[50px]">Img</TableHead>
              <TableHead className="w-[120px]">SKU Code</TableHead>
              <TableHead>Product Name</TableHead>
              <TableHead className="text-center w-[150px]">Requested Qty</TableHead>
              <TableHead className="text-center">Batch Size</TableHead>
              <TableHead className="text-right font-bold text-indigo-700">Adjusted Qty</TableHead>
              <TableHead>Remark</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {(isEditing ? editedItems : plan.items)?.map((item) => (
              <TableRow key={item.id} className="hover:bg-slate-50/50">
                {/* IMAGE PREVIEW ON HOVER */}
                <TableCell>
                  <HoverCard>
                    <HoverCardTrigger asChild>
                      <div className="cursor-help p-1 bg-slate-100 rounded flex items-center justify-center">
                        <ImageIcon className="h-4 w-4 text-slate-400" />
                      </div>
                    </HoverCardTrigger>
                    <HoverCardContent className="w-80">
                      <div className="space-y-2">
                        <img 
                          src={item.image_url || "/placeholder-sku.png"} 
                          alt={item.product_name} 
                          className="rounded-md object-cover w-full h-48"
                        />
                        <p className="text-sm font-semibold">{item.product_name}</p>
                      </div>
                    </HoverCardContent>
                  </HoverCard>
                </TableCell>

                <TableCell className="font-mono text-xs font-semibold">{item.sku_code}</TableCell>
                <TableCell className="text-sm">{item.product_name}</TableCell>
                
                {/* EDITABLE QTY */}
                <TableCell className="text-center">
                  {isEditing ? (
                    <Input 
                      type="number" 
                      value={item.raw_qty} 
                      onChange={(e) => handleQtyChange(item.id, Number(e.target.value))}
                      className="h-8 text-center"
                    />
                  ) : (
                    item.raw_qty.toLocaleString()
                  )}
                </TableCell>

                <TableCell className="text-center text-muted-foreground">{item.min_batch}</TableCell>
                
                {/* AUTO ADJUSTED QTY */}
                <TableCell className="text-right font-bold text-indigo-600 bg-indigo-50/30">
                  {item.adjusted_qty.toLocaleString()}
                </TableCell>

                {/* EDITABLE REMARK */}
                <TableCell>
                  {isEditing ? (
                    <Input 
                      value={item.remark || ""} 
                      onChange={(e) => handleRemarkChange(item.id, e.target.value)}
                      placeholder="Add note..."
                      className="h-8 text-xs"
                    />
                  ) : (
                    <span className="text-xs italic text-slate-400">{item.remark || "-"}</span>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}