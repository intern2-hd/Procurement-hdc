"use client";

import { useState, useRef, useMemo } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Combobox } from "@/components/ui/combobox";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ManufacturingPlanService } from "@/middleware/services/mfg_plan/mfg_plan_services";
import { toast } from "sonner";
import { Trash2, Upload, Save, Loader2, PackageOpen } from "lucide-react";
import Papa from "papaparse";

interface CreateMfgPlanFormProps {
  products: any[];
  isLoadingProducts: boolean;
  onSuccess: () => void;
  onLoading: (loading: boolean) => void;
}

export default function CreateMfgPlanForm({ 
  products, 
  isLoadingProducts, 
  onSuccess, 
  onLoading 
}: CreateMfgPlanFormProps) {
  const [planName, setPlanName] = useState("");
  const [items, setItems] = useState<any[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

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
    setItems(prev => prev.map(item => {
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
        const errors: string[] = [];

        results.data.forEach((row: any, index: number) => {
          const skuNameFromCsv = row.sku_name?.trim().toUpperCase();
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
            errors.push(`Row ${index + 1}: SKU not found`);
          }
        });

        setItems(newItems);
        if (errors.length > 0) {
          toast.warning("Imported with issues", { description: `${errors.length} SKUs were skipped.` });
        } else {
          toast.success("Bulk import successful");
        }
        if (fileInputRef.current) fileInputRef.current.value = ""; // Reset input
      }
    });
  };

  const handleSavePlan = async () => {
    if (!planName || items.length === 0) return toast.error("Please provide a name and at least one SKU");
    
    setIsSaving(true);
    onLoading(true); // Notify parent to disable dialog close
    
    try {
      await ManufacturingPlanService.createPlan({
        plan_name: planName,
        plan_month: new Date().getMonth() + 1,
        plan_year: new Date().getFullYear(),
        items: items.map(i => ({ sku_id: i.sku_id, qty: i.qty }))
      });
      
      toast.success("Manufacturing plan created successfully");
      setItems([]);
      setPlanName("");
      onSuccess();
    } catch (e) { 
      toast.error("Failed to save plan. Please try again."); 
    } finally {
      setIsSaving(false);
      onLoading(false);
    }
  };

  // Optimization: Memoize options for the Combobox
  const productOptions = useMemo(() => 
    products.map(p => ({ label: p.sku, value: String(p.id) })), 
  [products]);

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-2 duration-300">
      {/* Configuration Header */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end bg-slate-50/50 p-6 rounded-2xl border border-slate-100">
        <div className="md:col-span-5 space-y-1.5">
          <Label className="text-[10px] font-black uppercase text-slate-400 tracking-widest">Plan Name</Label>
          <Input 
            value={planName} 
            onChange={e => setPlanName(e.target.value)} 
            placeholder="e.g. June Production Run" 
            className="bg-white rounded-xl border-slate-200 focus:ring-indigo-500 h-11"
          />
        </div>
        
        <div className="md:col-span-4 space-y-1.5">
          <Label className="text-[10px] font-black uppercase text-slate-400 tracking-widest">Select Product</Label>
          <Combobox 
            options={productOptions} 
            onChange={handleAddSku} 
            placeholder={isLoadingProducts ? "Loading..." : "Search SKU..."} 
          />
        </div>

        <div className="md:col-span-3 flex gap-2">
          <input type="file" ref={fileInputRef} hidden accept=".csv" onChange={handleFileUpload} />
          <Button 
            variant="outline" 
            disabled={isSaving}
            onClick={() => fileInputRef.current?.click()} 
            className="w-full h-11 rounded-xl border-dashed border-2 hover:bg-white hover:border-indigo-400 transition-all text-[10px] font-black uppercase tracking-widest"
          >
            <Upload className="mr-2 h-4 w-4" /> Bulk CSV
          </Button>
        </div>
      </div>

      {/* Table Section */}
      <div className="border border-slate-100 rounded-[1.5rem] overflow-hidden shadow-sm bg-white">
        <Table>
          <TableHeader className="bg-slate-50/80">
            <TableRow className="hover:bg-transparent border-slate-100">
              <TableHead className="text-[10px] font-black uppercase text-slate-400 py-4">Product Details</TableHead>
              <TableHead className="text-center text-[10px] font-black uppercase text-slate-400">Req. Qty</TableHead>
              <TableHead className="text-center text-[10px] font-black uppercase text-slate-400">Min Batch</TableHead>
              <TableHead className="text-center text-[10px] font-black uppercase text-indigo-500 bg-indigo-50/30">Adjusted Qty</TableHead>
              <TableHead className="w-[80px]"></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5} className="h-48 text-center">
                   <div className="flex flex-col items-center gap-2 text-slate-300">
                      <PackageOpen size={40} strokeWidth={1} />
                      <p className="text-[10px] font-black uppercase tracking-widest">No products in current plan</p>
                   </div>
                </TableCell>
              </TableRow>
            ) : (
              items.map(item => (
                <TableRow key={item.sku_id} className="border-slate-50 group hover:bg-slate-50/30 transition-colors">
                  <TableCell className="font-bold text-slate-700">{item.sku_code}</TableCell>
                  <TableCell className="text-center">
                    <Input 
                      type="number" 
                      value={item.qty || ""}
                      disabled={isSaving}
                      className="w-24 h-9 mx-auto text-center font-bold bg-white rounded-lg focus:ring-indigo-500" 
                      onChange={e => updateQty(item.sku_id, Number(e.target.value))} 
                    />
                  </TableCell>
                  <TableCell className="text-center text-xs font-bold text-slate-400">{item.min_batch}</TableCell>
                  <TableCell className="text-center bg-indigo-50/20">
                    <span className="font-black text-indigo-600 text-sm">
                      {item.batch_adjusted.toLocaleString()}
                    </span>
                  </TableCell>
                  <TableCell className="text-right pr-6">
                    <Button 
                      variant="ghost" 
                      size="icon" 
                      disabled={isSaving}
                      className="opacity-0 group-hover:opacity-100 transition-opacity hover:bg-red-50"
                      onClick={() => setItems(items.filter(i => i.sku_id !== item.sku_id))}
                    >
                      <Trash2 className="h-4 w-4 text-red-400" />
                    </Button>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      {/* Footer Actions */}
      <div className="flex justify-end pt-4">
        <Button 
          onClick={handleSavePlan} 
          disabled={items.length === 0 || isSaving || !planName}
          className="w-full md:w-[240px] h-14 bg-slate-900 hover:bg-indigo-600 text-white font-black uppercase text-[10px] tracking-[0.2em] rounded-2xl shadow-2xl transition-all active:scale-95"
        >
          {isSaving ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          ) : (
            <Save className="mr-2 h-4 w-4" />
          )}
          {isSaving ? "Finalizing Plan..." : "Save & Finalize Plan"}
        </Button>
      </div>
    </div>
  );
}