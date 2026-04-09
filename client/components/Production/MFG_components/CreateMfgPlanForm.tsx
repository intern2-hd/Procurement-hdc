"use client";

import { useState, useRef } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Combobox } from "@/components/ui/combobox";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ManufacturingPlanService } from "@/middleware/services/mfg_plan/mfg_plan_services";
import { toast } from "sonner";
import { Trash2, Upload, FileSpreadsheet, Save } from "lucide-react";
import Papa from "papaparse"; // Install via: npm install papaparse

export default function CreateMfgPlanForm({ products, isLoadingProducts, onSuccess }) {
  const [planName, setPlanName] = useState("");
  const [items, setItems] = useState([]);
  const fileInputRef = useRef(null);

  // --- Core Logic: Add SKU ---
  const handleAddSku = (skuId: string) => {
    const product = products.find(p => String(p.id) === skuId);
    if (!product) return;
    if (items.find(item => item.sku_id === product.id)) return toast.error("SKU already added");

    setItems(prev => [...prev, {
      sku_id: product.id,
      sku_code: product.sku,
      qty: 0,
      batch_adjusted: 0,
      min_batch: product.min_batch_qty || 1
    }]);
  };

  // --- Logic: Calculation ---
  const updateQty = (skuId: number, rawQty: number) => {
    setItems(items.map(item => {
      if (item.sku_id === skuId) {
        const batchSize = item.min_batch;
        const adjusted = Math.ceil(rawQty / batchSize) * batchSize;
        return { ...item, qty: rawQty, batch_adjusted: adjusted };
      }
      return item;
    }));
  };

  // --- Logic: Bulk Upload Parser ---
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    Papa.parse(file, {
      header: true,
      skipEmptyLines: true,
      complete: (results) => {
        const newItems = [...items];
        const errors = [];

        results.data.forEach((row: any, index) => {
          const skuNameFromCsv = row.sku_name?.trim().toUpperCase(); // Normalize CSV input
          const qty = Number(row.qty);
          
          const product = products.find(p => p.sku.toUpperCase() === skuNameFromCsv);
          if (product) {
            if (!newItems.find(i => i.sku_id === product.id)) {
              const batchSize = product.min_batch_qty || 1;
              newItems.push({
                sku_id: product.id,
                sku_code: product.sku,
                qty: qty,
                batch_adjusted: Math.ceil(qty / batchSize) * batchSize,
                min_batch: batchSize
              });
            }
          } else {
            errors.push(`Row ${index + 1}: SKU "${skuName}" not found`);
          }
        });

        setItems(newItems);
        if (errors.length > 0) {
          toast.warning("Imported with issues", { description: errors.join(", ") });
        } else {
          toast.success("Bulk import successful");
        }
      }
    });
  };

  const handleSavePlan = async () => {
    if (!planName || items.length === 0) return toast.error("Please provide a name and at least one SKU");
    try {
      await ManufacturingPlanService.createPlan({
        plan_name: planName,
        plan_month: new Date().getMonth() + 1, // Auto-filled
        plan_year: new Date().getFullYear(),   // Auto-filled
        items: items.map(i => ({ sku_id: i.sku_id, qty: i.qty }))
      });
      toast.success("Plan saved successfully");
      setItems([]);
      setPlanName("");
      if (onSuccess) onSuccess();
    } catch (e) { toast.error("Failed to save plan"); }
  };

  return (
    <div className="space-y-4">
      {/* Top Header */}
      <div className="flex flex-col md:flex-row gap-4 items-end bg-slate-50 p-4 rounded-lg border">
        <div className="flex-1 w-full">
          <Label className="text-xs font-bold uppercase text-slate-500">Plan Description</Label>
          <Input 
            value={planName} 
            onChange={e => setPlanName(e.target.value)} 
            placeholder="e.g. Summer Batch - Phase 1" 
            className="bg-white"
          />
        </div>
        
        <div className="flex-1 w-full">
          <Label className="text-xs font-bold uppercase text-slate-500">Quick Add SKU</Label>
          <Combobox 
            options={products.map(p => ({ label: p.sku, value: String(p.id) }))} 
            onChange={handleAddSku} 
            placeholder={isLoadingProducts ? "Syncing SKUs..." : "Search product..."} 
          />
        </div>

        <div className="flex gap-2">
          <input type="file" ref={fileInputRef} hidden accept=".csv" onChange={handleFileUpload} />
          <Button variant="outline" onClick={() => fileInputRef.current.click()} className="whitespace-nowrap border-dashed">
            <Upload className="mr-2 h-4 w-4" /> Bulk CSV
          </Button>
        </div>
      </div>

      {/* Table Section */}
      <div className="border rounded-md overflow-hidden bg-white">
        <Table>
          <TableHeader className="bg-slate-50">
            <TableRow>
              <TableHead className="w-[40%]">Product SKU</TableHead>
              <TableHead>Required Qty</TableHead>
              <TableHead>Min Batch</TableHead>
              <TableHead className="text-blue-700">Adjusted Batch Qty</TableHead>
              <TableHead className="w-[50px]"></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5} className="text-center py-10 text-slate-400">
                  No SKUs added yet. Search above or upload a CSV.
                </TableCell>
              </TableRow>
            ) : (
              items.map(item => (
                <TableRow key={item.sku_id}>
                  <TableCell className="font-medium">{item.sku_code}</TableCell>
                  <TableCell>
                    <Input 
                      type="number" 
                      value={item.qty || ""}
                      className="w-28 h-8" 
                      onChange={e => updateQty(item.sku_id, Number(e.target.value))} 
                    />
                  </TableCell>
                  <TableCell className="text-slate-500 text-sm">{item.min_batch}</TableCell>
                  <TableCell className="font-bold text-blue-600">
                    {item.batch_adjusted.toLocaleString()}
                  </TableCell>
                  <TableCell>
                    <Button variant="ghost" size="sm" onClick={() => setItems(items.filter(i => i.sku_id !== item.sku_id))}>
                      <Trash2 className="h-4 w-4 text-red-400" />
                    </Button>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      <div className="flex justify-end pt-2">
        <Button 
          onClick={handleSavePlan} 
          disabled={items.length === 0}
          className="w-full md:w-auto px-12 bg-indigo-600 hover:bg-indigo-700 shadow-lg"
        >
          <Save className="mr-2 h-4 w-4" /> Save & Finalize Plan
        </Button>
      </div>
    </div>
  );
}