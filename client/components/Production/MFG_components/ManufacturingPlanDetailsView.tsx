"use client";

import React, { useState, useEffect } from "react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/components/ui/hover-card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import {
  Dialog,
  DialogContent,
} from "@/components/ui/dialog";
import { 
  Edit3, Save, X, Image as ImageIcon, 
  FileUp, Loader2, CheckCircle2, Factory, ListChecks,
  PackagePlus, Type, FileStack, AlertCircle, Info,
  ClipboardList,
  UserCheck,
  ChevronDown, ChevronUp, Boxes, Trash2,
  Lock, ShieldAlert, Package, Layers, Mail,
  SlidersHorizontal
} from "lucide-react";
import { toast } from "sonner";
import { ManufacturingPlanService } from "@/middleware/services/mfg_plan/mfg_plan_services";
import useStore from "@/stores/authStore";
import MraPlanDetails from "../MFG_components/Mra_Plan_Details";
import DailyProductionBatchList from "../MFG_components/Mfg_daily_batch_list";
import PlanTaskAllocation from "./PlanTaskAllocation";
import ProductionQcTab from "./ProductionQcTab";

export default function ManufacturingPlanDetailsView({ plan, onRefresh,allUsers }) {
  // --- Auth & Permissions ---
  const { user } = useStore();
  const canAdjustStock = user?.role === 7 || user?.id === 11 || user?.id === 466 || user?.id === 16;

  // --- Plan Type ---
  const isRepair = Boolean(
    plan?.is_repair ||
    plan?.plan_name?.toLowerCase().includes("repair") ||
    plan?.plan_name?.toLowerCase().includes("r&m")
  );

  // --- UI States ---
  const [isEditing, setIsEditing] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [isCreatingBatch, setIsCreatingBatch] = useState(false);
  const [isDeletingSku, setIsDeletingSku] = useState(null);
  const [editedItems, setEditedItems] = useState<any[]>([]);
  
  // --- Stock Adjustment State ---
  const [stockToAdjust, setStockToAdjust] = useState<{
    sku_id: number;
    sku_code: string;
    product_name?: string;
    current_stock: number;
  } | null>(null);
  const [bomRefreshTrigger, setBomRefreshTrigger] = useState(0);

  // --- Daily Plan Assignment States ---
  const [dailyPlanName, setDailyPlanName] = useState("");
  const [customBatchQtys, setCustomBatchQtys] = useState<Record<string | number, number>>({}); // Stores custom qty inputs: { itemId: number }
  const [selectedIds, setSelectedIds] = useState<any[]>([]);
  const [sfgSelectedIds, setSfgSelectedIds] = useState<number[]>([]);
  const [sfgCustomBatchQtys, setSfgCustomBatchQtys] = useState<Record<number, number>>({});
  const [expandedRows, setExpandedRows] = useState<any[]>([]);
  // --- SFG Lock State: { [skuId]: BomComponent[] } — populated by BOMStatusTable callbacks ---
  const [lockedFgItems, setLockedFgItems] = useState<Record<number, any[]>>({});
  // --- Lock Dialog ---
  const [lockDialogInfo, setLockDialogInfo] = useState<{
    violations: any[];
    lockedFgIds: number[];
    readyFgIds: number[];
  } | null>(null);
  const [isSendingMail, setIsSendingMail] = useState(false);

  const handleStockUpdated = () => {
    onRefresh();
    setBomRefreshTrigger(prev => prev + 1);
    if (lockDialogInfo && stockToAdjust) {
      const updatedViolations = (lockDialogInfo.violations || []).filter(
        (v: any) => (v.sfg_sku_id || v.component_id) !== stockToAdjust.sku_id
      );
      if (updatedViolations.length === 0) {
        setLockDialogInfo(null);
        toast.success("All BOM shortages resolved! You can now create the daily dispatch.");
      } else {
        setLockDialogInfo(prev => prev ? {
          ...prev,
          violations: updatedViolations,
        } : null);
      }
    }
  };

  // --- Helpers ---
  const selectableItems = plan.items.filter(item => !item.is_fully_assigned);

  const toggleSelect = (id) => {
    setSelectedIds(prev => prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id]);
  };

  const toggleExpandedRow = (id) => {
    setExpandedRows(prev => prev.includes(id) ? prev.filter(r => r !== id) : [...prev, id]);
  };

  const toggleSelectAll = () => {
    if (selectedIds.length === selectableItems.length) setSelectedIds([]);
    else setSelectedIds(selectableItems.map(i => i.id));
  };

  const handleCustomQtyChange = (itemId, val) => {
    const numVal = parseFloat(val);
    setCustomBatchQtys(prev => ({ ...prev, [itemId]: numVal }));
  };

  const handleDeleteSku = async (skuId) => {
    try {
      setIsDeletingSku(skuId);
      await ManufacturingPlanService.removeSkuFromPlan(plan.id, skuId);
      toast.success("SKU and all its data completely removed from plan!");
      onRefresh();
    } catch (error) {
      toast.error(error.message || "Failed to remove SKU");
    } finally {
      setIsDeletingSku(null);
    }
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
    if (selectedIds.length === 0 && sfgSelectedIds.length === 0) {
      toast.error("Select at least one SKU or Sub-Assembly");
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
          batch_qty: customBatchQtys[i.id] !== undefined ? customBatchQtys[i.id] : i.remaining_qty 
        }));
      
      const sfgItemsToBatch = sfgSelectedIds.map(sfgId => ({
          sku_id: sfgId,
          batch_qty: sfgCustomBatchQtys[sfgId] || 1,
          is_sfg: true
      }));

      const allItemsToBatch = [...itemsToBatch, ...sfgItemsToBatch];

      await ManufacturingPlanService.createDailyBatch({
        plan_id: plan.id,
        daily_plan_name: dailyPlanName,
        items: allItemsToBatch,
        ...(isRepair ? { batch_type: "repair & maintance" } : {})
      });

      toast.success("Daily Production Dispatch Created!");
      setSelectedIds([]);
      setSfgSelectedIds([]);
      setDailyPlanName("");
      setCustomBatchQtys({});
      setSfgCustomBatchQtys({});
      onRefresh();
    } catch (error: any) {
      const payload = error?.body?.data ?? error?.body ?? error;

      if (payload?.error === "SFG_BATCH_LOCK" && Array.isArray(payload?.violations) && payload.violations.length > 0) {
        setLockDialogInfo({
          violations: payload.violations,
          lockedFgIds: payload.locked_fg_ids || [],
          readyFgIds: payload.ready_fg_ids || [],
        });
      } else {
        toast.error(payload?.message || error?.message || "Failed to create batch");
      }
    } finally {
      setIsCreatingBatch(false);
    }
  };

  const handleSendShortageMail = async () => {
    if (!lockDialogInfo) return;
    try {
      setIsSendingMail(true);
      await ManufacturingPlanService.sendShortageMail({
        plan_id: plan.id,
        plan_name: plan.plan_name,
        violations: lockDialogInfo.violations,
      });
      toast.success("Shortage report sent successfully!");
    } catch (error: any) {
      toast.error(error.message || "Failed to send mail");
    } finally {
      setIsSendingMail(false);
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
          {(selectedIds.length > 0 || sfgSelectedIds.length > 0) && (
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
                    <p className="text-2xl font-black text-white leading-none">{selectedIds.length + sfgSelectedIds.length} Items</p>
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
                  <TableHead className="text-center text-xs font-black uppercase text-slate-400">MFG Target</TableHead>
                  <TableHead className="text-center text-xs font-black uppercase text-slate-400">Production Progress</TableHead>
                  {/* 🚀 CUSTOM BATCH ASSIGNMENT COLUMN */}
                  <TableHead className="text-center text-xs font-black uppercase text-indigo-600 bg-indigo-50/30 px-6">Remaining Batch Qty</TableHead>
                  <TableHead className="text-right pr-8 text-xs font-black uppercase text-slate-400">Actions / Remarks</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(isEditing ? editedItems : plan.items)?.map((item) => {
                  const isComplete = item.is_fully_assigned;
                  const isPartial = item.already_batched > 0 && !isComplete;
                  const isSelected = selectedIds.includes(item.id);

                  return (
                    <React.Fragment key={item.id}>
                    <TableRow 
                      className={`h-24 transition-colors ${isSelected ? 'bg-indigo-50/30' : ''} ${isComplete ? 'opacity-50 bg-slate-50' : ''} ${lockedFgItems[item.sku_id]?.length > 0 ? 'bg-rose-50/20' : ''}`}
                    >
                      <TableCell className="pl-8">
                        {lockedFgItems[item.sku_id]?.length > 0 ? (
                          <button
                            onClick={() => setLockDialogInfo({
                              violations: lockedFgItems[item.sku_id],
                              lockedFgIds: [item.sku_id],
                              readyFgIds: []
                            })}
                            className="h-5 w-5 flex items-center justify-center text-rose-500 hover:text-rose-700 transition-colors"
                            title="BOM material shortage — click to view details"
                          >
                            <Lock size={14} />
                          </button>
                        ) : (
                          <Checkbox 
                            checked={isSelected} 
                            onCheckedChange={() => toggleSelect(item.id)} 
                            disabled={isComplete || isEditing}
                            className="h-5 w-5 rounded-md"
                          />
                        )}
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
                        <div className="flex flex-col text-left group/item relative">
                          <div className="flex items-center gap-2 mb-1">
                            {item.has_bom && (
                              <button 
                                onClick={(e) => { e.stopPropagation(); toggleExpandedRow(item.id); }}
                                className="h-5 w-5 bg-indigo-50 text-indigo-600 rounded-md flex items-center justify-center hover:bg-indigo-100 transition-colors"
                              >
                                {expandedRows.includes(item.id) ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                              </button>
                            )}
                            <span className="font-mono text-[11px] font-black text-indigo-600 uppercase tracking-tighter">{item.sku_code}</span>
                            {isComplete ? (
                              <Badge className="bg-green-100 text-green-700 hover:bg-green-100 border-none h-4 text-[8px] font-black uppercase tracking-widest px-2">Complete</Badge>
                            ) : isPartial ? (
                              <Badge className="bg-amber-100 text-amber-700 hover:bg-amber-100 border-none h-4 text-[8px] font-black uppercase tracking-widest px-2">Partial</Badge>
                            ) : null}
                            {lockedFgItems[item.sku_id]?.length > 0 && !isRepair && (
                              <Badge className="bg-rose-100 text-rose-600 hover:bg-rose-100 border-none h-4 text-[8px] font-black uppercase tracking-widest px-2 gap-0.5 flex items-center">
                                <Lock size={7} className="mr-0.5" />BOM Short
                              </Badge>
                            )}
                          </div>
                          <span className="text-sm font-black text-slate-700 line-clamp-1 uppercase tracking-tight">{item.product_name}</span>
                        </div>
                      </TableCell>
                      <TableCell className="text-center font-mono text-sm font-bold text-slate-500">
                        <div className="flex items-center justify-center gap-1.5">
                          <span>{item.available_stock !== undefined ? item.available_stock.toLocaleString() : "0"}</span>
                          {canAdjustStock && (
                            <button
                              onClick={() => setStockToAdjust({
                                sku_id: item.sku_id,
                                sku_code: item.sku_code,
                                product_name: item.product_name,
                                current_stock: item.available_stock || 0
                              })}
                              className="p-1 text-slate-400 hover:text-indigo-600 rounded hover:bg-slate-100 transition-colors"
                              title="Adjust Stock (Dev / Admin)"
                            >
                              <SlidersHorizontal size={12} />
                            </button>
                          )}
                        </div>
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
                          <div className="flex flex-col items-center gap-0.5 font-mono">
                            <div className="flex items-end gap-1">
                              <span className={`text-xs font-black ${isComplete ? 'text-green-600' : 'text-slate-700'}`}>{item.already_batched || 0}</span>
                              <span className="text-[10px] font-bold text-slate-400">/ {item.adjusted_qty} Batched</span>
                            </div>
                            {(item.completed_qty || 0) > 0 && (
                              <span className="text-[9px] font-bold text-emerald-500 tracking-wider">
                                {item.completed_qty} COMPLETED
                              </span>
                            )}
                          </div>
                          <div className="w-24 h-1.5 bg-slate-100 rounded-full overflow-hidden border">
                            <div 
                              className={`h-full transition-all duration-700 ${isComplete ? 'bg-green-500' : 'bg-indigo-500'}`} 
                              style={{ width: `${Math.min((item.already_batched / (item.adjusted_qty || 1)) * 100, 100)}%` }} 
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
                          <div className="flex items-center justify-end gap-3 text-slate-400 italic">
                             <span className="text-xs line-clamp-1">{item.remark || "---"}</span>
                             {item.remark && <Info size={12} className="text-slate-200" />}
                             <AlertDialog>
                                <AlertDialogTrigger asChild>
                                  <button
                                      disabled={isDeletingSku === item.sku_id}
                                      className="text-rose-400 hover:text-rose-600 hover:bg-rose-50 p-1.5 rounded-lg transition-colors ml-2"
                                      title="Remove SKU from Plan"
                                  >
                                    {isDeletingSku === item.sku_id ? <Loader2 size={16} className="animate-spin" /> : <Trash2 size={16} />}
                                  </button>
                                </AlertDialogTrigger>
                                <AlertDialogContent>
                                  <AlertDialogHeader>
                                    <AlertDialogTitle className="text-slate-800 font-black">Are you absolutely sure?</AlertDialogTitle>
                                    <AlertDialogDescription className="text-slate-500">
                                      This will completely remove the SKU <strong className="text-slate-700">{item.sku_code}</strong> from this manufacturing plan. 
                                      All associated daily batches, material issues, and production tasks will be permanently deleted. 
                                      This action cannot be undone.
                                    </AlertDialogDescription>
                                  </AlertDialogHeader>
                                  <AlertDialogFooter>
                                    <AlertDialogCancel className="font-bold rounded-xl">Cancel</AlertDialogCancel>
                                    <AlertDialogAction 
                                      onClick={(e) => { e.stopPropagation(); handleDeleteSku(item.sku_id); }}
                                      className="bg-rose-600 text-white hover:bg-rose-700 font-bold rounded-xl"
                                    >
                                      Yes, Remove SKU
                                    </AlertDialogAction>
                                  </AlertDialogFooter>
                                </AlertDialogContent>
                             </AlertDialog>
                          </div>
                        )}
                      </TableCell>
                    </TableRow>
                    {expandedRows.includes(item.id) && (
                      <TableRow className="bg-slate-50/50 hover:bg-slate-50/50">
                        <TableCell colSpan={8} className="p-0 border-b border-indigo-100">
                              <BOMStatusTable 
                                planId={plan.id} 
                                skuId={item.sku_id}
                                parentSkuCode={item.sku_code}
                                sfgSelectedIds={sfgSelectedIds}
                                setSfgSelectedIds={setSfgSelectedIds}
                                sfgCustomBatchQtys={sfgCustomBatchQtys}
                                setSfgCustomBatchQtys={setSfgCustomBatchQtys}
                                onLockStatusChange={(skuId, shortages) => {
                                  setLockedFgItems(prev => ({
                                    ...prev,
                                    [skuId]: shortages,
                                  }));
                                }}
                                canAdjustStock={canAdjustStock}
                                onAdjustStock={(stockItem) => setStockToAdjust(stockItem)}
                                refreshTrigger={bomRefreshTrigger}
                                isRepair={isRepair}
                              />
                            </TableCell>
                      </TableRow>
                    )}
                    </React.Fragment>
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
              <div className="flex items-center gap-2"><Lock size={8} className="text-rose-500" /> BOM Material Short — Create sub-batch first</div>
          </div>

          {/* 🔴 BOM SHORTAGE & PRE-FLIGHT CHECKLIST DIALOG */}
          <Dialog open={!!lockDialogInfo} onOpenChange={(open) => {
            if (!open) {
              setLockDialogInfo(null);
              setSelectedIds([]);
              setSfgSelectedIds([]);
              setCustomBatchQtys({});
              setSfgCustomBatchQtys({});
            }
          }}>
            <DialogContent className="max-w-xl rounded-3xl border-0 shadow-2xl p-0 overflow-hidden">
              {/* Header */}
              <div className="bg-gradient-to-br from-rose-600 to-rose-700 p-6 text-white">
                <div className="flex items-center gap-3 mb-2">
                  <div className="bg-white/20 p-2.5 rounded-2xl">
                    <ShieldAlert className="h-6 w-6" />
                  </div>
                  <div>
                    <p className="text-[10px] font-black uppercase tracking-widest text-rose-200">Pre-flight Checklist Failed</p>
                    <h2 className="text-xl font-black">
                      {lockDialogInfo?.lockedFgIds.length || Object.keys(
                        (lockDialogInfo?.violations || []).reduce((acc: any, v: any) => {
                          acc[v.fg_sku] = true;
                          return acc;
                        }, {})
                      ).length} SKU(s) Locked
                    </h2>
                  </div>
                </div>
                <p className="text-xs text-rose-100 font-medium leading-relaxed">
                  Sub-assembly (SFG) requirements are incomplete. Each SFG component must have available stock or a completed Tally Entry in this plan before the parent FG batch can be dispatched.
                </p>
              </div>

              {/* Body */}
              <div className="p-6 space-y-4 max-h-[60vh] overflow-y-auto">
                {Object.entries(
                  (lockDialogInfo?.violations || []).reduce((acc: any, v: any) => {
                    acc[v.fg_sku] = acc[v.fg_sku] || [];
                    acc[v.fg_sku].push(v);
                    return acc;
                  }, {})
                ).map(([fgSku, issues]: [string, any]) => (
                  <div key={fgSku} className="rounded-2xl border border-rose-100 bg-rose-50/20 p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Badge className="bg-rose-100 text-rose-700 hover:bg-rose-100 border-none font-black text-xs">
                          {fgSku}
                        </Badge>
                        <span className="text-xs font-bold text-rose-600">
                          {issues.length} Shortage{issues.length > 1 ? "s" : ""}
                        </span>
                      </div>
                    </div>

                    <div className="space-y-2">
                      {issues.map((s: any, idx: number) => (
                        <div key={idx} className="flex items-center justify-between bg-white p-3 rounded-xl border border-rose-100">
                          <div className="flex items-center gap-3">
                            <div className="p-2 rounded-lg bg-purple-100 text-purple-700">
                              <Layers size={14} />
                            </div>
                            <div>
                              <p className="font-mono text-xs font-black text-slate-800">{s.sfg_sku}</p>
                              <p className="text-[10px] font-semibold text-slate-500 truncate max-w-[200px]">{s.sfg_name}</p>
                            </div>
                          </div>
                          <div className="text-right flex items-center gap-3">
                            <div>
                              {s.lock_reason === "raw_material_pending" ? (
                                <Badge className="bg-red-100 text-red-800 border-none font-black text-[9px] uppercase tracking-wider">
                                  RM Issue Pending
                                </Badge>
                              ) : s.lock_reason === "production_pending" ? (
                                <Badge className="bg-orange-100 text-orange-800 border-none font-black text-[9px] uppercase tracking-wider">
                                  Production Pending
                                </Badge>
                              ) : s.lock_reason === "extra_material_pending" ? (
                                <Badge className="bg-amber-100 text-amber-800 border-none font-black text-[9px] uppercase tracking-wider">
                                  Extra Material Pending
                                </Badge>
                              ) : s.lock_reason === "tally_pending" ? (
                                <Badge className="bg-amber-100 text-amber-800 border-none font-black text-[9px] uppercase tracking-wider">
                                  Tally Pending
                                </Badge>
                              ) : (
                                <Badge className="bg-rose-100 text-rose-800 border-none font-black text-[9px] uppercase tracking-wider">
                                  No Batch
                                </Badge>
                              )}
                              <p className="text-[9px] font-bold text-slate-400 mt-0.5">Stock: {s.available_stock}</p>
                            </div>
                            {canAdjustStock && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => setStockToAdjust({
                                  sku_id: s.sfg_sku_id || s.component_id,
                                  sku_code: s.sfg_sku,
                                  product_name: s.sfg_name,
                                  current_stock: s.available_stock || 0
                                })}
                                className="h-7 px-2.5 text-[10px] font-bold text-indigo-600 border-indigo-200 hover:bg-indigo-50 rounded-xl"
                              >
                                Adjust Stock
                              </Button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}

                {/* If there are ready SKUs */}
                {lockDialogInfo?.readyFgIds && lockDialogInfo.readyFgIds.length > 0 && (
                  <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 flex items-center justify-between">
                    <div>
                      <p className="text-xs font-black text-emerald-800 uppercase tracking-wide">
                        {lockDialogInfo.readyFgIds.length} SKU(s) Ready to Dispatch
                      </p>
                      <p className="text-[10px] font-semibold text-emerald-600">
                        You can create the daily batch for the cleared SKUs now.
                      </p>
                    </div>
                  </div>
                )}
              </div>

              {/* Footer */}
              <div className="p-4 bg-slate-50 border-t flex items-center justify-end gap-3">
                <button
                  onClick={handleSendShortageMail}
                  disabled={isSendingMail}
                  className="px-5 h-11 bg-indigo-100 text-indigo-700 font-black rounded-2xl hover:bg-indigo-200 transition-colors text-xs uppercase tracking-wider disabled:opacity-50 flex items-center gap-2"
                >
                  {isSendingMail ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mail size={16} />}
                  Send Mail
                </button>
                <button
                  onClick={() => {
                    setLockDialogInfo(null);
                    setSelectedIds([]);
                    setSfgSelectedIds([]);
                    setCustomBatchQtys({});
                    setSfgCustomBatchQtys({});
                  }}
                  className="px-5 h-11 bg-white border border-slate-200 text-slate-700 font-black rounded-2xl hover:bg-slate-100 transition-colors text-xs uppercase tracking-wider"
                >
                  Close
                </button>
                {lockDialogInfo?.readyFgIds && lockDialogInfo.readyFgIds.length > 0 && (
                  <button
                    onClick={() => {
                      const lockedIds = lockDialogInfo.lockedFgIds;
                      setSelectedIds((prev) => prev.filter((id) => {
                        const item = plan.items.find((i: any) => i.id === id);
                        return item && !lockedIds.includes(item.sku_id);
                      }));
                      setLockDialogInfo(null);
                      toast.info("Unselected locked SKUs. Click CREATE DAILY DISPATCH to proceed with ready items.");
                    }}
                    className="px-6 h-11 bg-emerald-600 text-white font-black rounded-2xl hover:bg-emerald-700 transition-colors text-xs uppercase tracking-wider shadow-md"
                  >
                    Proceed with {lockDialogInfo.readyFgIds.length} Ready SKU(s)
                  </button>
                )}
              </div>
            </DialogContent>
          </Dialog>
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

      {/* 📦 STOCK ADJUSTMENT MODAL */}
      <StockAdjustmentModal
        isOpen={!!stockToAdjust}
        onClose={() => setStockToAdjust(null)}
        sku={stockToAdjust}
        planId={plan.id}
        onStockUpdated={handleStockUpdated}
      />
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// BOM STATUS TABLE — shows sub-assembly/RM components + stock + lock detection
// ─────────────────────────────────────────────────────────────────────────────
function BOMStatusTable({ 
  planId, 
  skuId, 
  parentSkuCode, 
  sfgSelectedIds, 
  setSfgSelectedIds, 
  sfgCustomBatchQtys, 
  setSfgCustomBatchQtys, 
  onLockStatusChange,
  canAdjustStock,
  onAdjustStock,
  refreshTrigger,
  isRepair
}: {
  planId: number;
  skuId: number;
  parentSkuCode: string;
  sfgSelectedIds: number[];
  setSfgSelectedIds: React.Dispatch<React.SetStateAction<number[]>>;
  sfgCustomBatchQtys: Record<number, number>;
  setSfgCustomBatchQtys: React.Dispatch<React.SetStateAction<Record<number, number>>>;
  onLockStatusChange?: (skuId: number, shortages: any[]) => void;
  canAdjustStock?: boolean;
  onAdjustStock?: (item: any) => void;
  refreshTrigger?: number;
  isRepair?: boolean;
}) {
  const [bomData, setBomData] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    ManufacturingPlanService.getBomStatus(planId, skuId)
    .then(data => {
      const arr = Array.isArray(data) ? data : (data?.data || []);
      setBomData(arr);

      // ── Lock detection: find SFGs with zero stock AND tally not complete ──
      const shortages = isRepair ? [] : arr.filter((b: any) => {
        const isSfg = b.product_type === 'Semi Finished';
        const hasNoStock = (b.available_stock ?? 0) <= 0;
        const tallyNotDone = !b.sfg_tally_complete;
        return isSfg && hasNoStock && tallyNotDone;
      }).map((b: any) => ({
        fg_sku: parentSkuCode,
        fg_sku_id: skuId,
        sfg_sku: b.sku_code,
        sfg_sku_id: b.component_id,
        sfg_name: b.product_name,
        available_stock: b.available_stock,
        lock_reason: b.stage || (!b.has_batch_in_plan ? "no_batch" : "tally_pending")
      }));

      onLockStatusChange?.(skuId, shortages);
      setLoading(false);
    })
    .catch(err => {
      console.error(err);
      setLoading(false);
    });
  }, [planId, skuId, refreshTrigger, isRepair]);

  if (loading) return (
    <div className="p-5 flex items-center justify-center gap-2 text-xs text-slate-400">
      <Loader2 className="h-4 w-4 animate-spin" />Loading BOM components...
    </div>
  );
  if (!bomData.length) return (
    <div className="p-5 text-center text-xs text-slate-400">No BOM components found for this SKU.</div>
  );

  const isSfg = (type: string) => type === 'Semi Finished';

  return (
    <div className="p-4 bg-slate-50/80 border-y border-indigo-100 space-y-3">
      {/* Header */}
      <div className="flex items-center gap-2 px-1">
        <div className="p-1.5 bg-indigo-100 rounded-lg">
          <Boxes className="h-3.5 w-3.5 text-indigo-600" />
        </div>
        <h4 className="font-black text-xs text-slate-700 uppercase tracking-widest">BOM Components — {parentSkuCode}</h4>
        <div className="ml-auto text-[9px] font-bold text-slate-400 uppercase tracking-widest">
          {bomData.filter(b => isSfg(b.product_type)).length} SFG &middot; {bomData.filter(b => !isSfg(b.product_type)).length} Material
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-sm">
        <Table>
          <TableHeader>
            <TableRow className="bg-slate-50 hover:bg-slate-50 border-b border-slate-200">
              <TableHead className="w-8 pl-4">
                <input
                  type="checkbox"
                  className="h-3 w-3 accent-indigo-600 cursor-pointer"
                  checked={bomData.length > 0 && bomData.every(b => sfgSelectedIds.includes(b.component_id))}
                  onChange={(e) => {
                    if (e.target.checked) {
                      setSfgSelectedIds(prev => [...new Set([...prev, ...bomData.map(b => b.component_id)])]);
                    } else {
                      const idsToRemove = bomData.map(b => b.component_id);
                      setSfgSelectedIds(prev => prev.filter(id => !idsToRemove.includes(id)));
                    }
                  }}
                />
              </TableHead>
              <TableHead className="text-[9px] font-black uppercase text-slate-400 tracking-wider">Component</TableHead>
              <TableHead className="text-[9px] font-black uppercase text-slate-400 tracking-wider">Type</TableHead>
              <TableHead className="text-center text-[9px] font-black uppercase text-slate-400 tracking-wider">Available Stock</TableHead>
              <TableHead className="text-center text-[9px] font-black uppercase text-slate-400 tracking-wider">Stage Status</TableHead>
              <TableHead className="text-center text-[9px] font-black uppercase text-slate-400 tracking-wider">Batch Qty</TableHead>
              <TableHead className="text-center text-[9px] font-black uppercase text-slate-400 tracking-wider">RM Issued</TableHead>
              <TableHead className="text-center text-[9px] font-black uppercase text-slate-400 tracking-wider rounded-r-lg">Production</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {bomData.map((bom) => {
              const isLockRow = isSfg(bom.product_type) && (bom.available_stock ?? 0) <= 0 && !bom.sfg_tally_complete;
              const isSelected = sfgSelectedIds.includes(bom.component_id);
              return (
                <TableRow
                  key={bom.component_id}
                  className={`border-b border-slate-100 transition-colors ${
                    isLockRow ? 'bg-rose-50/40 hover:bg-rose-50/60' : 'hover:bg-slate-50/80'
                  } ${ isSelected ? 'bg-indigo-50/30' : '' }`}
                >
                  <TableCell className="pl-4">
                    <input
                      type="checkbox"
                      className="h-3 w-3 accent-indigo-600 cursor-pointer"
                      checked={isSelected}
                      onChange={(e) => {
                        if (e.target.checked) setSfgSelectedIds(p => [...p, bom.component_id]);
                        else setSfgSelectedIds(p => p.filter(id => id !== bom.component_id));
                      }}
                    />
                  </TableCell>

                  {/* Component info */}
                  <TableCell>
                    <div className="flex flex-col">
                      <span className={`font-mono text-[10px] font-black uppercase ${ isLockRow ? 'text-rose-600' : 'text-indigo-600' }`}>{bom.sku_code}</span>
                      <span className="text-[9px] font-semibold text-slate-500 max-w-[160px] truncate">{bom.product_name}</span>
                    </div>
                  </TableCell>

                  {/* Type badge */}
                  <TableCell>
                    <Badge className={`border-none text-[8px] font-black uppercase tracking-wider ${
                      bom.product_type === 'Semi Finished' ? 'bg-purple-100 text-purple-700 hover:bg-purple-100' :
                      bom.product_type === 'Raw Material' ? 'bg-amber-100 text-amber-700 hover:bg-amber-100' :
                      bom.product_type === 'Packaging' ? 'bg-sky-100 text-sky-700 hover:bg-sky-100' :
                      'bg-slate-100 text-slate-600 hover:bg-slate-100'
                    }`}>
                      {bom.product_type ?? 'Unknown'}
                    </Badge>
                  </TableCell>

                  {/* Available stock */}
                  <TableCell className="text-center">
                    <div className="flex items-center justify-center gap-1">
                      <span className={`text-sm font-black ${ (bom.available_stock ?? 0) <= 0 ? 'text-rose-600' : 'text-emerald-600' }`}>
                        {bom.available_stock ?? 0}
                      </span>
                      {canAdjustStock && (
                        <button
                          onClick={() => onAdjustStock?.({
                            sku_id: bom.component_id,
                            sku_code: bom.sku_code,
                            product_name: bom.product_name,
                            current_stock: bom.available_stock ?? 0
                          })}
                          className="p-1 text-slate-400 hover:text-indigo-600 rounded hover:bg-slate-100 transition-colors"
                          title="Adjust Stock (Dev / Admin)"
                        >
                          <SlidersHorizontal size={11} />
                        </button>
                      )}
                    </div>
                    {isLockRow && (
                      <p className="text-[8px] font-black text-rose-500 uppercase tracking-wider">Short</p>
                    )}
                  </TableCell>

                  {/* Stage / Tally status */}
                  <TableCell className="text-center">
                    {isSfg(bom.product_type) ? (
                      bom.stage === "tally_done" || bom.sfg_tally_complete ? (
                        <Badge className="bg-emerald-100 text-emerald-700 hover:bg-emerald-100 border-none text-[8px] font-black uppercase">
                          Tally Done
                        </Badge>
                      ) : bom.stage === "extra_material_pending" ? (
                        <Badge className="bg-amber-100 text-amber-800 hover:bg-amber-100 border-none text-[8px] font-black uppercase">
                          Extra Mat Pending
                        </Badge>
                      ) : bom.stage === "production_pending" ? (
                        <Badge className="bg-orange-100 text-orange-800 hover:bg-orange-100 border-none text-[8px] font-black uppercase">
                          Prod Pending
                        </Badge>
                      ) : bom.stage === "raw_material_pending" ? (
                        <Badge className="bg-rose-100 text-rose-700 hover:bg-rose-100 border-none text-[8px] font-black uppercase">
                          RM Pending
                        </Badge>
                      ) : bom.stage === "tally_pending" ? (
                        <Badge className="bg-amber-100 text-amber-700 hover:bg-amber-100 border-none text-[8px] font-black uppercase">
                          Tally Pending
                        </Badge>
                      ) : (
                        <Badge className="bg-rose-100 text-rose-600 hover:bg-rose-100 border-none text-[8px] font-black uppercase">
                          No Batch
                        </Badge>
                      )
                    ) : (
                      <span className="text-[9px] text-slate-300 font-black">—</span>
                    )}
                  </TableCell>

                  {/* Batch qty input */}
                  <TableCell className="text-center">
                    <Input
                      type="number"
                      min="1"
                      placeholder="Qty"
                      value={sfgCustomBatchQtys[bom.component_id] || ""}
                      onChange={(e) => {
                        const val = e.target.value ? parseInt(e.target.value) : undefined;
                        if (val !== undefined) setSfgCustomBatchQtys(prev => ({ ...prev, [bom.component_id]: val }));
                        else { const n = { ...sfgCustomBatchQtys }; delete n[bom.component_id]; setSfgCustomBatchQtys(n); }
                      }}
                      className="w-16 h-7 text-xs px-1 text-center font-bold mx-auto"
                    />
                  </TableCell>

                  {/* RM Issued */}
                  <TableCell className="text-center">
                    {bom.raw_material_issued ? (
                      <Badge className="bg-green-100 text-green-700 hover:bg-green-100 text-[8px] border-none font-bold uppercase">✓ {bom.issued_qty}</Badge>
                    ) : (
                      <span className="text-[9px] text-slate-400 font-black">Pending</span>
                    )}
                  </TableCell>

                  {/* Production status */}
                  <TableCell className="text-center">
                    {bom.production_completed ? (
                      <Badge className="bg-emerald-100 text-emerald-700 hover:bg-emerald-100 text-[8px] border-none font-bold uppercase">Done</Badge>
                    ) : bom.has_batch_in_plan ? (
                      <span className="text-[8px] font-black uppercase tracking-wider text-indigo-500">{bom.production_status_text}</span>
                    ) : (
                      <span className="text-[9px] text-slate-300 font-black">{bom.production_status_text}</span>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>

      {/* Lock warning footer if any SFG is short (bypassed for repair plans) */}
      {!isRepair && bomData.some(b => isSfg(b.product_type) && (b.available_stock ?? 0) <= 0 && !b.sfg_tally_complete) && (
        <div className="flex items-start gap-3 bg-rose-50 border border-rose-200 rounded-2xl p-3.5">
          <ShieldAlert className="h-4 w-4 text-rose-500 shrink-0 mt-0.5" />
          <div>
            <p className="text-[10px] font-black text-rose-700 uppercase tracking-wider mb-0.5">Batch Locked for {parentSkuCode}</p>
            <p className="text-[10px] font-semibold text-rose-600 leading-relaxed">
              Sub-assemblies require completed Tally Entry before batching {parentSkuCode}.
              Select them above and create their batch first, then submit their Tally Entry.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// STOCK ADJUSTMENT MODAL — restricted to Role 7, User ID 11, User ID 16, User ID 466
// ─────────────────────────────────────────────────────────────────────────────
function StockAdjustmentModal({ isOpen, onClose, sku, planId, onStockUpdated }: {
  isOpen: boolean;
  onClose: () => void;
  sku: { sku_id: number; sku_code: string; product_name?: string; current_stock: number } | null;
  planId?: number;
  onStockUpdated: () => void;
}) {
  const [newStock, setNewStock] = useState(sku?.current_stock ?? 0);
  const [remarks, setRemarks] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (sku) {
      setNewStock(sku.current_stock ?? 0);
      setRemarks("");
    }
  }, [sku]);

  const handleSubmit = async () => {
    if (!sku) return;
    if (newStock < 0) {
      toast.error("Stock quantity cannot be negative");
      return;
    }
    try {
      setSubmitting(true);
      await ManufacturingPlanService.adjustStock({
        sku_id: sku.sku_id,
        new_stock: Number(newStock),
        remarks: remarks || "Manual adjustment in Mfg Plan",
        plan_id: planId,
        action_source: "Manufacturing Plan Pre-Flight Checklist",
      });
      toast.success(`Stock for ${sku.sku_code} adjusted to ${newStock}!`);
      onStockUpdated();
      onClose();
    } catch (err: any) {
      toast.error(err?.body?.error || err?.message || "Failed to adjust stock");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="sm:max-w-[420px] rounded-3xl p-6 shadow-2xl">
        <div className="flex items-center gap-3 pb-3 border-b">
          <div className="p-2.5 bg-indigo-50 text-indigo-600 rounded-2xl">
            <Boxes className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-base font-black text-slate-800">Adjust Physical Stock</h3>
            <p className="font-mono text-xs font-bold text-indigo-600 uppercase">{sku?.sku_code}</p>
          </div>
        </div>

        {sku?.product_name && (
          <p className="text-xs text-slate-500 font-medium line-clamp-2">{sku.product_name}</p>
        )}

        <div className="space-y-4 py-2">
          <div className="grid grid-cols-2 gap-3 p-3 bg-slate-50 rounded-2xl border border-slate-100">
            <div>
              <p className="text-[10px] font-black text-slate-400 uppercase tracking-wider">Current Stock</p>
              <p className="text-lg font-black text-slate-700">{sku?.current_stock ?? 0}</p>
            </div>
            <div>
              <p className="text-[10px] font-black text-indigo-500 uppercase tracking-wider">New Stock</p>
              <p className="text-lg font-black text-indigo-600">{newStock}</p>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-700 uppercase tracking-wider">New Available / Physical Stock</label>
            <Input
              type="number"
              min="0"
              value={newStock}
              onChange={(e) => setNewStock(parseInt(e.target.value) || 0)}
              className="text-lg font-black h-12 rounded-xl"
              autoFocus
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-700 uppercase tracking-wider">Remarks (Optional)</label>
            <Input
              placeholder="e.g. Physical count verified on floor"
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              className="text-xs h-10 rounded-xl"
            />
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 pt-2 border-t">
          <Button variant="ghost" onClick={onClose} disabled={submitting} className="rounded-xl">
            Cancel
          </Button>
          <Button
            onClick={handleSubmit}
            disabled={submitting}
            className="bg-indigo-600 hover:bg-indigo-700 text-white font-black rounded-xl px-5"
          >
            {submitting ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <CheckCircle2 className="h-4 w-4 mr-2" />}
            Confirm Stock Update
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}