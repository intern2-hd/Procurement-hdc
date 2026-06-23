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
  FileUp, Loader2, CheckCircle2, Factory, ListChecks,
  PackagePlus, Type, FileStack, AlertCircle, Info,
  ClipboardList,
  UserCheck
} from "lucide-react";
import { toast } from "sonner";
import { ManufacturingPlanService } from "@/middleware/services/mfg_plan/mfg_plan_services";
import MraPlanDetails from "../MFG_components/Mra_Plan_Details";
import DailyProductionBatchList from "../MFG_components/Mfg_daily_batch_list";
import PlanTaskAllocation from "./PlanTaskAllocation";
import ProductionQcTab from "./ProductionQcTab";

export default function ManufacturingPlanDetailsView({ plan, onRefresh,allUsers }) {
  // --- UI States ---
  const [isEditing, setIsEditing] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [isCreatingBatch, setIsCreatingBatch] = useState(false);
  const [editedItems, setEditedItems] = useState([]);
  
  // --- Daily Plan Assignment States ---
  const [dailyPlanName, setDailyPlanName] = useState("");
  const [customBatchQtys, setCustomBatchQtys] = useState({}); // Stores custom qty inputs: { itemId: number }
  const [selectedIds, setSelectedIds] = useState([]);

  // --- Helpers ---
  const selectableItems = plan.items.filter(item => !item.is_fully_assigned);

  const toggleSelect = (id) => {
    setSelectedIds(prev => prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id]);
  };

  const toggleSelectAll = () => {
    if (selectedIds.length === selectableItems.length) setSelectedIds([]);
    else setSelectedIds(selectableItems.map(i => i.id));
  };

  const handleCustomQtyChange = (itemId, val) => {
    const numVal = parseFloat(val);
    setCustomBatchQtys(prev => ({ ...prev, [itemId]: numVal }));
  };

  // --- API Logic: MRA File Upload ---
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

  // --- API Logic: Edit Monthly Targets ---
  const startEditing = () => {
    setEditedItems(JSON.parse(JSON.stringify(plan.items))); 
    setIsEditing(true);
  };

  const handleEditQtyChange = (id, newRawQty) => {
    setEditedItems(prev => prev.map(item => {
      if (item.id === id) {
        const batchSize = item.min_batch || 1;
        const adjusted = Math.ceil(newRawQty / batchSize) * batchSize;
        return { ...item, raw_qty: newRawQty, adjusted_qty: adjusted };
      }
      return item;
    }));
  };

  const handleSaveMonthlyEdits = async () => {
    try {
      await ManufacturingPlanService.updatePlanItems(plan.id, {
        items: editedItems.map(i => ({
          item_id: i.id,
          raw_qty: i.raw_qty,
          remark: i.remark
        }))
      });
      toast.success("Monthly plan updated");
      setIsEditing(false);
      onRefresh();
    } catch (error) {
      toast.error("Failed to update targets");
    }
  };

  // --- API Logic: Create Daily Production Batch ---
  const handleCreateDailyBatch = async () => {
    if (selectedIds.length === 0) {
      toast.error("Select at least one SKU");
      return;
    }
    if (!dailyPlanName.trim()) {
      toast.error("Please enter a name for this Daily Plan");
      return;
    }

    try {
      setIsCreatingBatch(true);
      const itemsToBatch = plan.items
        .filter(i => selectedIds.includes(i.id))
        .map(i => ({
          sku_id: i.sku_id,
          // 🚀 Logic: Use custom qty if entered, otherwise default to remaining_qty
          batch_qty: customBatchQtys[i.id] !== undefined ? customBatchQtys[i.id] : i.remaining_qty 
        }));
      
      await ManufacturingPlanService.createDailyBatch({
        plan_id: plan.id,
        daily_plan_name: dailyPlanName,
        items: itemsToBatch
      });

      toast.success("Daily Production Dispatch Created!");
      setSelectedIds([]);
      setDailyPlanName("");
      setCustomBatchQtys({});
      onRefresh();
    } catch (error) {
      toast.error(error.message || "Failed to assign daily tasks");
    } finally {
      setIsCreatingBatch(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* 🏙️ TOP HEADER SECTION */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 bg-white p-6 rounded-2xl border shadow-sm">
        <div className="space-y-1">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-indigo-50 rounded-lg">
                <FileStack className="h-5 w-5 text-indigo-600" />
            </div>
            <div>
                <h2 className="text-2xl font-black text-slate-800 tracking-tight uppercase italic">{plan.plan_name}</h2>
                <div className="flex items-center gap-2">
                    <Badge variant={plan.status === 'mra_received' ? "default" : "secondary"} className="rounded-full px-3 text-[10px] font-bold uppercase tracking-wider">
                        {plan.status === 'mra_received' && <CheckCircle2 className="w-3 h-3 mr-1" />}
                        {plan.status.replace('_', ' ')}
                    </Badge>
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest border-l pl-2">
                        Timeline: {plan.created_at} 
                    </span>
                </div>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <input type="file" id="mra-upload-input" className="hidden" accept=".xlsx, .xls" onChange={handleMraUpload} disabled={isUploading} />
          <Button variant={plan.status === 'mra_received' ? "outline" : "default"} size="sm" className="h-10 rounded-xl px-4" disabled={isUploading} asChild>
            <label htmlFor="mra-upload-input" className="cursor-pointer flex items-center font-bold">
              {isUploading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <FileUp className="mr-2 h-4 w-4" />}
              {plan.status === 'mra_received' ? "Update MRA" : "Link Tally MRA"}
            </label>
          </Button>

          <div className="h-10 w-px bg-slate-200 mx-1 hidden md:block" />

          {!isEditing ? (
            <Button onClick={startEditing} variant="outline" size="sm" className="h-10 rounded-xl px-4 gap-2 font-bold">
              <Edit3 className="h-4 w-4" /> Edit Target
            </Button>
          ) : (
            <div className="flex gap-2">
              <Button onClick={() => setIsEditing(false)} variant="ghost" size="sm" className="h-10 rounded-xl text-rose-600 font-bold px-4">
                <X className="h-4 w-4 mr-2" /> Cancel
              </Button>
              <Button onClick={handleSaveMonthlyEdits} size="sm" className="h-10 rounded-xl bg-slate-900 text-white font-bold px-6">
                <Save className="h-4 w-4 mr-2" /> Save Edits
              </Button>
            </div>
          )}
        </div>
      </div>

      <Tabs defaultValue="production" className="w-full">
        <TabsList className="bg-slate-100/50 border rounded-xl p-1 gap-1">
          <TabsTrigger value="production" className="flex gap-2 rounded-lg font-bold data-[state=active]:bg-white data-[state=active]:shadow-sm">
            <Factory className="h-4 w-4" /> MFG Plan
          </TabsTrigger>
          <TabsTrigger value="mra" className="flex gap-2 rounded-lg font-bold data-[state=active]:bg-white data-[state=active]:shadow-sm">
            <ListChecks className="h-4 w-4" /> Raw Material Reqs
          </TabsTrigger>
          <TabsTrigger value="batches" className="flex gap-2 rounded-lg font-bold">
            <ClipboardList className="h-4 w-4" /> Daily Batches
          </TabsTrigger>
          <TabsTrigger value="allocation" className="flex gap-2 rounded-lg font-bold">
    <UserCheck className="h-4 w-4" /> Task Allocation
  </TabsTrigger>

  <TabsTrigger
  value="qc"
  className="flex gap-2 rounded-lg font-bold"
>
  <CheckCircle2 className="h-4 w-4" />
  Production QC
</TabsTrigger>
        </TabsList>

        <TabsContent value="production" className="mt-6 space-y-6">
          
          {/* 🚀 DYNAMIC DAILY PLAN CONFIGURATION BAR (Shows only when SKUs selected) */}
          {selectedIds.length > 0 && (
            <div className="flex flex-col md:flex-row items-center justify-between bg-indigo-600 p-5 rounded-[2rem] shadow-xl gap-6 animate-in slide-in-from-top-4 duration-500 border-b-4 border-indigo-800">
              <div className="flex items-center gap-4 w-full md:w-2/3">
                <div className="bg-white/20 p-3 rounded-2xl text-white shadow-inner">
                    <Type size={20} />
                </div>
                <div className="flex-1 space-y-1">
                    <p className="text-[10px] font-black text-indigo-100 uppercase tracking-[0.2em] ml-1">Plan Identifier</p>
                    <Input 
                        placeholder="e.g. Morning Shift - Floor 1 Production..."
                        value={dailyPlanName}
                        onChange={(e) => setDailyPlanName(e.target.value)}
                        className="bg-white/10 border-white/20 text-white placeholder:text-white/40 h-12 rounded-xl focus-visible:ring-white/30 text-lg font-bold"
                    />
                </div>
              </div>
              <div className="flex items-center gap-6">
                <div className="text-right hidden sm:block">
                    <p className="text-[10px] font-black text-indigo-100 uppercase tracking-widest">Selection</p>
                    <p className="text-2xl font-black text-white leading-none">{selectedIds.length} SKUs</p>
                </div>
                <Button size="lg" onClick={handleCreateDailyBatch} disabled={isCreatingBatch} className="bg-white text-indigo-600 hover:bg-slate-50 font-black rounded-2xl px-10 h-14 shadow-lg active:scale-95 transition-all">
                    {isCreatingBatch ? <Loader2 className="h-5 w-5 animate-spin mr-2" /> : <PackagePlus className="h-5 w-5 mr-2" />}
                    CREATE DAILY DISPATCH
                </Button>
              </div>
            </div>
          )}

          {/* 📋 MAIN SKUs TABLE */}
          <div className="border rounded-[2rem] bg-white overflow-hidden shadow-sm">
            <Table>
              <TableHeader className="bg-slate-50/50 border-b">
                <TableRow className="h-16 hover:bg-transparent">
                  <TableHead className="w-[60px] pl-8">
                    <Checkbox 
                      checked={selectedIds.length === selectableItems.length && selectableItems.length > 0} 
                      onCheckedChange={toggleSelectAll} 
                      disabled={selectableItems.length === 0 || isEditing}
                      className="h-5 w-5 rounded-md"
                    />
                  </TableHead>
                  <TableHead className="w-[80px] text-xs font-black uppercase text-slate-400">SKU Image</TableHead>
                  <TableHead className="text-xs font-black uppercase text-slate-400">SKU Identification</TableHead>
                  <TableHead className="text-center text-xs font-black uppercase text-slate-400">Available Stock</TableHead>
                  <TableHead className="text-center text-xs font-black uppercase text-slate-400">Monthly Target</TableHead>
                  <TableHead className="text-center text-xs font-black uppercase text-slate-400">Production Progress</TableHead>
                  {/* 🚀 CUSTOM BATCH ASSIGNMENT COLUMN */}
                  <TableHead className="text-center text-xs font-black uppercase text-indigo-600 bg-indigo-50/30 px-6">Adjusted Batch Qty</TableHead>
                  <TableHead className="text-right pr-8 text-xs font-black uppercase text-slate-400">Remarks</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(isEditing ? editedItems : plan.items)?.map((item) => {
                  const isComplete = item.is_fully_assigned;
                  const isPartial = item.already_batched > 0 && !isComplete;
                  const isSelected = selectedIds.includes(item.id);

                  return (
                    <TableRow 
                      key={item.id} 
                      className={`h-24 transition-colors ${isSelected ? 'bg-indigo-50/30' : ''} ${isComplete ? 'opacity-50 bg-slate-50' : ''}`}
                    >
                      <TableCell className="pl-8">
                        <Checkbox 
                          checked={isSelected} 
                          onCheckedChange={() => toggleSelect(item.id)} 
                          disabled={isComplete || isEditing}
                          className="h-5 w-5 rounded-md"
                        />
                      </TableCell>
                      <TableCell>
                        <HoverCard>
                          <HoverCardTrigger asChild>
                            <div className="h-14 w-14 bg-white rounded-2xl flex items-center justify-center border shadow-sm overflow-hidden group cursor-zoom-in">
                              {item.image_url ? (
                                <img src={item.image_url} alt="" className="object-cover w-full h-full group-hover:scale-110 transition-transform" />
                              ) : (
                                <ImageIcon className="h-6 w-6 text-slate-300" />
                              )}
                            </div>
                          </HoverCardTrigger>
                          <HoverCardContent className="w-80 p-0 shadow-2xl border-none overflow-hidden rounded-3xl">
                            <img src={item.image_url || "/placeholder.png"} className="w-full h-80 object-cover" />
                            <div className="p-4 bg-white">
                                <p className="text-xs font-black uppercase text-slate-400 tracking-widest">{item.sku_code}</p>
                                <p className="text-sm font-bold text-slate-700">{item.product_name}</p>
                            </div>
                          </HoverCardContent>
                        </HoverCard>
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-col text-left">
                          <div className="flex items-center gap-2 mb-1">
                            <span className="font-mono text-[11px] font-black text-indigo-600 uppercase tracking-tighter">{item.sku_code}</span>
                            {isComplete ? (
                              <Badge className="bg-green-100 text-green-700 hover:bg-green-100 border-none h-4 text-[8px] font-black uppercase tracking-widest px-2">Complete</Badge>
                            ) : isPartial ? (
                              <Badge className="bg-amber-100 text-amber-700 hover:bg-amber-100 border-none h-4 text-[8px] font-black uppercase tracking-widest px-2">Partial</Badge>
                            ) : null}
                          </div>
                          <span className="text-sm font-black text-slate-700 line-clamp-1 uppercase tracking-tight">{item.product_name}</span>
                        </div>
                      </TableCell>
                      <TableCell className="text-center font-mono text-sm font-bold text-slate-500">
                        {item.available_stock !== undefined ? item.available_stock.toLocaleString() : "0"}
                      </TableCell>
                      <TableCell className="text-center font-bold text-slate-600 text-lg">
                        {isEditing ? (
                          <div className="flex flex-col items-center gap-1">
                             <Input 
                                type="number" 
                                value={item.raw_qty} 
                                onChange={(e) => handleEditQtyChange(item.id, e.target.value)} 
                                className="h-10 w-24 text-center font-black border-slate-200 rounded-xl" 
                             />
                             <span className="text-[9px] font-bold text-slate-400 uppercase tracking-tighter">Adj: {item.adjusted_qty}</span>
                          </div>
                        ) : (
                          item.raw_qty.toLocaleString()
                        )}
                      </TableCell>
                      <TableCell className="text-center">
                        <div className="flex flex-col items-center gap-2">
                          <div className="flex items-end gap-1 font-mono">
                            <span className={`text-xs font-black ${isComplete ? 'text-green-600' : 'text-slate-700'}`}>{item.completed_qty || 0}</span>
                            <span className="text-[10px] font-bold text-slate-300">/ {item.adjusted_qty}</span>
                          </div>
                          <div className="w-24 h-1.5 bg-slate-100 rounded-full overflow-hidden border">
                            <div 
                              className={`h-full transition-all duration-700 ${isComplete ? 'bg-green-500' : 'bg-indigo-500'}`} 
                              style={{ width: `${Math.min((item.already_batched / item.adjusted_qty) * 100, 100)}%` }} 
                            />
                          </div>
                        </div>
                      </TableCell>

                      {/* 🚀 DYNAMIC ASSIGN QTY INPUT CELL */}
                      <TableCell className="text-center bg-indigo-50/10 px-6">
                        <div className="flex flex-col items-center gap-2">
                           <div className="relative group">
                             <Input 
                                type="number"
                                disabled={!isSelected || isComplete || isEditing}
                                value={isSelected ? (customBatchQtys[item.id] !== undefined ? customBatchQtys[item.id] : item.remaining_qty) : ""}
                                placeholder={item.remaining_qty.toString()}
                                onChange={(e) => handleCustomQtyChange(item.id, e.target.value)}
                                className={`h-12 w-28 text-center text-lg font-black rounded-2xl border-2 transition-all shadow-sm
                                    ${isSelected ? 'border-indigo-500 bg-white ring-4 ring-indigo-50' : 'border-slate-100 bg-slate-50 opacity-40'}
                                `}
                             />
                             {isSelected && !isComplete && (
                                <div className="absolute -top-3 -right-3 bg-indigo-600 text-white p-1 rounded-full shadow-lg">
                                    <Edit3 size={10} />
                                </div>
                             )}
                           </div>
                           <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest">
                             {item.remaining_qty} Units Max
                           </p>
                        </div>
                      </TableCell>

                      <TableCell className="text-right pr-8">
                        {isEditing ? (
                          <Input 
                            value={item.remark || ""} 
                            onChange={(e) => setEditedItems(prev => prev.map(i => i.id === item.id ? { ...i, remark: e.target.value } : i))} 
                            className="h-10 text-xs rounded-xl" 
                            placeholder="Add instruction..."
                          />
                        ) : (
                          <div className="flex items-center justify-end gap-2 text-slate-400 italic">
                             <span className="text-xs line-clamp-1">{item.remark || "---"}</span>
                             {item.remark && <Info size={12} className="text-slate-200" />}
                          </div>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
          
          {/* Legend / Info Footer */}
          <div className="flex items-center gap-6 p-4 text-[10px] font-bold text-slate-400 uppercase tracking-widest">
              <div className="flex items-center gap-2"><div className="h-2 w-2 rounded-full bg-indigo-500" /> Planned</div>
              <div className="flex items-center gap-2"><div className="h-2 w-2 rounded-full bg-green-500" /> Fully Assigned</div>
              <div className="flex items-center gap-2"><div className="h-2 w-2 rounded-full bg-amber-500" /> Partially Assigned</div>
          </div>
        </TabsContent>

        <TabsContent value="mra">
           <MraPlanDetails planId={plan.id} />
        </TabsContent>
        <TabsContent value="batches" className="mt-6">
           <DailyProductionBatchList planId={plan.id} />
        </TabsContent>
        <TabsContent value="allocation" className="mt-6">
  <PlanTaskAllocation 
    plan={plan} 
    allUsers={allUsers} 
    onRefresh={onRefresh} 
  />

  
        </TabsContent>

        <TabsContent value="qc" className="mt-6">
  <ProductionQcTab
    planId={plan.id}
    onRefresh={onRefresh}
  />
</TabsContent>
      </Tabs>
    </div>
  );
}