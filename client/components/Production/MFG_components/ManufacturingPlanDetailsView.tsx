"use client";

import { useState, useMemo } from "react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/components/ui/hover-card";
import { Checkbox } from "@/components/ui/checkbox";
import { 
  Edit3, Save, X, Image as ImageIcon, 
  FileUp, Loader2, FileSpreadsheet, 
  CheckCircle2, AlertCircle, Factory, ListChecks,
  Send, PackagePlus
} from "lucide-react";
import { toast } from "sonner";
import { ManufacturingPlanService } from "@/middleware/services/mfg_plan/mfg_plan_services";
import MraPlanDetails from "../MFG_components/Mra_Plan_Details";

export default function ManufacturingPlanDetailsView({ plan, onRefresh }) {
  const [isEditing, setIsEditing] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [isCreatingBatch, setIsCreatingBatch] = useState(false);
  const [editedItems, setEditedItems] = useState([]);
  
  // --- Selection Logic ---
  const [selectedIds, setSelectedIds] = useState([]);

  const toggleSelect = (id) => {
    setSelectedIds(prev => prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id]);
  };

  const toggleSelectAll = () => {
    if (selectedIds.length === plan.items.length) setSelectedIds([]);
    else setSelectedIds(plan.items.map(i => i.id));
  };

  // --- Logic: MRA File Upload ---
  const handleMraUpload = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;

    try {
      setIsUploading(true);
      await ManufacturingPlanService.uploadMraExcel(plan.id, file);
      toast.success("MRA Report Linked & Processed!");
      onRefresh(); 
    } catch (error) {
      toast.error(error.message || "Failed to upload MRA");
    } finally {
      setIsUploading(false);
      event.target.value = ""; 
    }
  };

  // --- Logic: Edit Mode ---
  const startEditing = () => {
    setEditedItems(JSON.parse(JSON.stringify(plan.items))); 
    setIsEditing(true);
  };

  const handleQtyChange = (id, newRawQty) => {
    setEditedItems(prev => prev.map(item => {
      if (item.id === id) {
        const batchSize = item.min_batch || 1;
        const adjusted = Math.ceil(newRawQty / batchSize) * batchSize;
        return { ...item, raw_qty: newRawQty, adjusted_qty: adjusted };
      }
      return item;
    }));
  };

  const handleSave = async () => {
    try {
      await ManufacturingPlanService.updatePlanItems(plan.id, {
        items: editedItems.map(i => ({
          item_id: i.id,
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

  // --- Logic: Create Daily Production Batch ---
  const handleCreateDailyBatch = async () => {
    if (selectedIds.length === 0) {
      toast.error("Select at least one SKU to create a daily plan");
      return;
    }

    try {
      setIsCreatingBatch(true);
      const itemsToBatch = plan.items.filter(i => selectedIds.includes(i.id));
      
      await ManufacturingPlanService.createDailyBatch({
        plan_id: plan.id,
        items: itemsToBatch.map(i => ({
          sku_id: i.sku_id,
          batch_qty: i.remaining_qty // Or allow user to input a partial qty
        }))
      });

      toast.success("Daily Production Tasks Assigned!");
      setSelectedIds([]);
      onRefresh();
    } catch (error) {
      toast.error("Failed to assign daily tasks");
    } finally {
      setIsCreatingBatch(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* --- HEADER ACTIONS --- */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 bg-white p-4 rounded-xl border shadow-sm">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <h2 className="text-xl font-bold text-slate-800">{plan.plan_name}</h2>
            <Badge variant={plan.status === 'mra_received' ? "default" : "secondary"} className="capitalize">
              {plan.status === 'mra_received' && <CheckCircle2 className="w-3 h-3 mr-1" />}
              {plan.status.replace('_', ' ')}
            </Badge>
          </div>
          <p className="text-sm text-slate-500">Timeline: {plan.month}/{plan.year}</p>
        </div>

        <div className="flex flex-wrap gap-2">
          <input type="file" id="mra-upload-input" className="hidden" accept=".xlsx, .xls" onChange={handleMraUpload} disabled={isUploading} />
          <Button variant={plan.status === 'mra_received' ? "outline" : "default"} size="sm" disabled={isUploading} asChild>
            <label htmlFor="mra-upload-input" className="cursor-pointer flex items-center">
              {isUploading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <FileUp className="mr-2 h-4 w-4" />}
              {plan.status === 'mra_received' ? "Update MRA" : "Link Tally MRA"}
            </label>
          </Button>

          <div className="h-8 w-px bg-slate-200 mx-1 hidden md:block" />

          {!isEditing ? (
            <Button onClick={startEditing} variant="outline" size="sm" className="gap-2">
              <Edit3 className="h-4 w-4" /> Edit Monthly Target
            </Button>
          ) : (
            <div className="flex gap-1">
              <Button onClick={() => setIsEditing(false)} variant="ghost" size="sm" className="text-red-600"><X className="h-4 w-4" /></Button>
              <Button onClick={handleSave} size="sm" className="bg-indigo-600 text-white"><Save className="h-4 w-4 mr-2" /> Save Changes</Button>
            </div>
          )}
        </div>
      </div>

      <Tabs defaultValue="production" className="w-full">
        <TabsList className="bg-slate-100 rounded-lg p-1">
          <TabsTrigger value="production" className="flex gap-2"><Factory className="h-4 w-4" /> Monthly Plan</TabsTrigger>
          <TabsTrigger value="mra" className="flex gap-2"><ListChecks className="h-4 w-4" /> Raw Material Reqs</TabsTrigger>
        </TabsList>

        <TabsContent value="production" className="mt-4 space-y-4">
          {/* Action Bar for Selection */}
          {selectedIds.length > 0 && (
            <div className="flex items-center justify-between bg-indigo-50 border border-indigo-100 p-3 rounded-lg animate-in fade-in slide-in-from-top-2">
              <p className="text-sm font-medium text-indigo-700">
                {selectedIds.length} SKU(s) selected for daily production
              </p>
              <Button size="sm" onClick={handleCreateDailyBatch} disabled={isCreatingBatch} className="bg-indigo-600 hover:bg-indigo-700">
                {isCreatingBatch ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <PackagePlus className="h-4 w-4 mr-2" />}
                Create Daily Production Plan
              </Button>
            </div>
          )}

          <div className="border rounded-xl bg-white overflow-hidden shadow-sm">
            <Table>
              <TableHeader className="bg-slate-50/50">
                <TableRow>
                  <TableHead className="w-[40px]">
                    <Checkbox checked={selectedIds.length === plan.items.length} onCheckedChange={toggleSelectAll} />
                  </TableHead>
                  <TableHead className="w-[60px]">Img</TableHead>
                  <TableHead>SKU Details</TableHead>
                  <TableHead className="text-center">Monthly Target</TableHead>
                  <TableHead className="text-center text-slate-400">Progess</TableHead>
                  <TableHead className="text-right font-bold text-indigo-700">Adjusted Batch Qty</TableHead>
                  <TableHead>Remark</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(isEditing ? editedItems : plan.items)?.map((item) => (
                  <TableRow key={item.id} className={`${selectedIds.includes(item.id) ? 'bg-indigo-50/30' : ''}`}>
                    <TableCell>
                      <Checkbox 
                        checked={selectedIds.includes(item.id)} 
                        onCheckedChange={() => toggleSelect(item.id)} 
                        disabled={item.is_fully_assigned}
                      />
                    </TableCell>
                    <TableCell>
                      <HoverCard>
                        <HoverCardTrigger asChild>
                          <div className="h-10 w-10 bg-slate-100 rounded-lg flex items-center justify-center border overflow-hidden">
                            {item.image_url ? <img src={item.image_url} alt="" className="object-cover w-full h-full" /> : <ImageIcon className="h-4 w-4 text-slate-400" />}
                          </div>
                        </HoverCardTrigger>
                        <HoverCardContent className="w-64 p-0 shadow-xl border-none">
                          <img src={item.image_url || "/placeholder.png"} className="w-full h-64 object-cover rounded-md" />
                        </HoverCardContent>
                      </HoverCard>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-col">
                        <span className="font-mono text-[10px] font-bold text-indigo-600 uppercase tracking-tighter">{item.sku_code}</span>
                        <span className="text-sm font-semibold text-slate-700 line-clamp-1">{item.product_name}</span>
                      </div>
                    </TableCell>
                    <TableCell className="text-center font-medium">
                      {isEditing ? (
                        <Input type="number" value={item.raw_qty} onChange={(e) => handleQtyChange(item.id, Number(e.target.value))} className="h-8 w-20 mx-auto text-center" />
                      ) : (
                        item.raw_qty.toLocaleString()
                      )}
                    </TableCell>
                    <TableCell className="text-center">
                       <div className="flex flex-col items-center gap-1">
                          <span className="text-[10px] font-bold text-slate-500">{item.already_batched || 0} / {item.adjusted_qty}</span>
                          <div className="w-16 h-1 bg-slate-100 rounded-full overflow-hidden">
                             <div className="h-full bg-green-500" style={{ width: `${(item.already_batched / item.adjusted_qty) * 100}%` }} />
                          </div>
                       </div>
                    </TableCell>
                    <TableCell className="text-right font-black text-indigo-600">
                       <div className="flex flex-col items-end">
                        <span>{item.adjusted_qty.toLocaleString()}</span>
                        <span className="text-[9px] text-slate-400 uppercase tracking-widest">{item.uom || 'Nos'}</span>
                       </div>
                    </TableCell>
                    <TableCell>
                      {isEditing ? (
                        <Input value={item.remark || ""} onChange={(e) => setEditedItems(prev => prev.map(i => i.id === item.id ? { ...i, remark: e.target.value } : i))} className="h-8 text-xs" />
                      ) : (
                        <span className="text-xs text-slate-400 italic line-clamp-1">{item.remark || "---"}</span>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </TabsContent>

        <TabsContent value="mra">
           <MraPlanDetails planId={plan.id} />
        </TabsContent>
      </Tabs>
    </div>
  );
}