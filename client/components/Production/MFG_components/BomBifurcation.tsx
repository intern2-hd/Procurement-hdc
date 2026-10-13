'use client';

import React, { useState, useEffect } from 'react';
import { 
  Plus, Layers, Box, Edit3, X, 
  PackagePlus, Loader2, ImageIcon, 
  CheckCircle2, Save, Lock, AlertCircle,
  ArrowLeft
} from 'lucide-react';
import { ProductsService } from '@/middleware/services/product-master/ProductsService';
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { ManufacturingPlanService } from '@/middleware/services/mfg_plan/mfg_plan_services';
import { toast } from "sonner";
import { useRouter } from 'next/navigation';

interface Props {
  ticketLinkId: string;
  mainSku: any;
  scannedPool: any[];
  bomTemplate: any[];
}

export default function BomBifurcation({ ticketLinkId, mainSku, scannedPool, bomTemplate }: Props) {
  const router = useRouter();

  // --- 1. STATE MANAGEMENT ---
  const [hierarchy, setHierarchy] = useState<any[]>([]); 
  const [directMaterials, setDirectMaterials] = useState<any[]>([]); 
  const [unallocated, setUnallocated] = useState<any[]>([]); 
  
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // new previously bom 
const [previousBom, setPreviousBom] = useState<any[]>([]);
const [isLoadingPreviousBom, setIsLoadingPreviousBom] = useState(false);

const [manualSkuSearch, setManualSkuSearch] = useState("");
const [manualSkuResults, setManualSkuResults] = useState<any[]>([]);
const [manualQty, setManualQty] = useState<Record<number, number>>({});
const [isManualSearching, setIsManualSearching] = useState(false);
const [splitQty, setSplitQty] = useState<Record<string, number>>({});

  // --- 2. INITIALIZATION & RECONCILIATION ---
  useEffect(() => {

  if (mainSku.is_approved) {

    // Create template lookup
    const templateMap = new Map(
      bomTemplate.map(t => [t.component_id, t])
    );

    // -------------------------
    // LEVEL 2 WIP NODES
    // -------------------------
    const wipNodes = bomTemplate
      .filter(item => item.level === 2)
      .map(wip => {

        // map children from scanned pool
        const scannedChildren = scannedPool
          .filter(s => s.parent_id === wip.component_id)
          .map(scan => {
            const templateChild =
              wip.children?.find(
                (c: any) => c.component_id === scan.component_id
              );
            return {
              ...scan,
              qty_per_piece: templateChild?.qty_per_piece || 0
            };
          });

        // CRITICAL FIX: Preserve existing BOM template children that were NOT scanned
        const existingChildren = (wip.children || [])
          .filter((tc: any) => !scannedPool.some((s: any) => s.component_id === tc.component_id && s.parent_id === wip.component_id))
          .map((tc: any) => ({
            ...tc,
            line_id: `template_${wip.component_id}_${tc.component_id}`,
            qty_per_piece: tc.qty_per_piece,
            actual_consumption: tc.qty_per_piece,
            per_piece_consumption: tc.qty_per_piece,
            is_template_only: true
          }));

        return {
          ...wip,
          children: [...scannedChildren, ...existingChildren]
        };
      });

    // -------------------------
    // DIRECT MATERIALS
    // -------------------------
    const direct = scannedPool
      .filter(
        s =>
          s.parent_id === mainSku.id &&
          templateMap.has(s.component_id)
      )
      .map(scan => {

        const templateItem =
          templateMap.get(scan.component_id);

        return {
          ...scan,

          // 🔥 IMPORTANT
          qty_per_piece:
            templateItem?.qty_per_piece || 0
        };
      });

    // CRITICAL FIX: Add existing BOM template direct materials that were NOT scanned
    const existingDirect = bomTemplate
      .filter((t: any) => t.level !== 2 && !scannedPool.some((s: any) => s.component_id === t.component_id && s.parent_id === mainSku.id))
      .map((t: any) => ({
        ...t,
        line_id: `template_${mainSku.id}_${t.component_id}`,
        qty_per_piece: t.qty_per_piece || 0,
        actual_consumption: t.qty_per_piece || 0,
        per_piece_consumption: t.qty_per_piece || 0,
        scanned_qty: t.qty_per_piece || 0,
        is_template_only: true
      }));

    const finalDirect = [...direct, ...existingDirect];

    // -------------------------
    // EXTRAS
    // -------------------------
    const extras = scannedPool.filter(
      s =>
        s.parent_id === mainSku.id &&
        !templateMap.has(s.component_id)
    );

    setHierarchy(wipNodes);
    setDirectMaterials(finalDirect);
    setUnallocated(extras);

  } else {

    setHierarchy(
      bomTemplate
        .filter(item => item.level === 2)
        .map(w => ({
          ...w,
          children: []
        }))
    );

    setUnallocated(scannedPool);
    setDirectMaterials([]);
  }

}, [
  scannedPool,
  bomTemplate,
  mainSku.id,
  mainSku.is_approved
]);

  // --- 3. SEARCH LOGIC ---
  useEffect(() => {
    const searchSubAssemblies = async () => {
      if (searchQuery.trim().length > 1) {
        setIsSearching(true);
        try {
          const response = await ProductsService.getAllProducts({ 
            search: searchQuery,
            type: 'semi_finished' 
          });
          const filtered = response.filter((p: any) => 
            p.sku.toLowerCase().includes(searchQuery.toLowerCase()) && p.id !== mainSku.id
          );
          setSearchResults(filtered);
        } catch (err) {
          console.error("Search failed", err);
        } finally {
          setIsSearching(false);
        }
      } else {
        setSearchResults([]);
      }
    };
    const debounceId = setTimeout(searchSubAssemblies, 400);
    return () => clearTimeout(debounceId);
  }, [searchQuery, mainSku.id]);

  

  // Bom api //
  useEffect(() => {
  const loadPreviousBom = async () => {

    console.log("Loading previous BOM for mainSku:", mainSku);

    if (!mainSku?.id ) return;

    setIsLoadingPreviousBom(true);

    try {
      const response =
        await ManufacturingPlanService.getPreviouslyAddedBom(
          mainSku.id
        );

        console.log("Previous BOM Response:", response);

      setPreviousBom(response || []);

    } catch (err) {
      console.error(err);
    } finally {
      setIsLoadingPreviousBom(false);
    }
  };

  loadPreviousBom();

}, [mainSku.id, mainSku.is_approved]);


//  Manual search for skus to add to bom

useEffect(() => {

  const searchSkus = async () => {

    if (manualSkuSearch.trim().length < 2) {
      setManualSkuResults([]);
      return;
    }

    setIsManualSearching(true);

    try {

  const response = await ProductsService.getAllProducts({
    search: manualSkuSearch
  });

  const filtered = response.filter((p: any) =>
    p.id !== mainSku.id &&
    (
      p.sku?.toLowerCase().includes(manualSkuSearch.toLowerCase()) ||
      p.name?.toLowerCase().includes(manualSkuSearch.toLowerCase())
    )
  );

  setManualSkuResults(filtered);

} catch (err) {
  console.error(err);

} finally {
  setIsManualSearching(false);
}
  };

  const debounce = setTimeout(searchSkus, 400);

  return () => clearTimeout(debounce);

}, [manualSkuSearch, mainSku.id]);


const handleManualSkuAdd = (product: any) => {

  const qty = manualQty[product.id];

  if (!qty || qty <= 0) {
    toast.error("Enter valid quantity");
    return;
  }

  const newItem = {
    line_id: `manual_${Date.now()}`,
    component_id: product.id,
    sku: product.sku,
    image_url: product.image_url,
    scanned_qty: qty,
    actual_consumption: qty,
    per_piece_consumption: qty,
    uom: product.unit_of_measure,
    parent_id: null,
    is_manual: true
  };

  setUnallocated(prev => [...prev, newItem]);

  setManualSkuSearch("");
  setManualSkuResults([]);

  toast.success("SKU added to scanned pool");
};

  // --- 4. BIFURCATION ACTIONS ---
  const handleAllocate = (item: any, targetId: number) => {
    const defaultQty = item.per_piece_consumption || item.scanned_qty || 0;
    const qtyToAllocate = splitQty[item.line_id] !== undefined ? splitQty[item.line_id] : defaultQty;
    
    if (qtyToAllocate <= 0) {
      toast.error("Quantity must be greater than 0");
      return;
    }
    if (qtyToAllocate > defaultQty) {
      toast.error(`Cannot allocate more than available (${defaultQty})`);
      return;
    }

    const isFullAllocation = qtyToAllocate >= defaultQty;
    const allocatedItem = { 
      ...item, 
      line_id: isFullAllocation ? item.line_id : `${item.line_id}_${Date.now()}`,
      actual_consumption: qtyToAllocate,
      per_piece_consumption: qtyToAllocate
    };

    if (isFullAllocation) {
      setUnallocated(prev => prev.filter(i => i.line_id !== item.line_id));
    } else {
      setUnallocated(prev => prev.map(i => {
        if (i.line_id === item.line_id) {
           const remain = defaultQty - qtyToAllocate;
           return { ...i, per_piece_consumption: remain, scanned_qty: remain, actual_consumption: remain };
        }
        return i;
      }));
    }

    if (targetId === mainSku.id) {
      setDirectMaterials(prev => [...prev, allocatedItem]);
    } else {
      setHierarchy(prev => prev.map(node => {
        if (node.component_id === targetId) {
          return { ...node, children: [...(node.children || []), allocatedItem] };
        }
        return node;
      }));
    }

    setSplitQty(prev => {
      const next = { ...prev };
      delete next[item.line_id];
      return next;
    });
  };

  const handleDeallocate = (item: any, isDirect: boolean, parentId?: number) => {
    if (isDirect) {
      setDirectMaterials(prev => prev.filter(i => i.line_id !== item.line_id));
    } else {
      setHierarchy(prev => prev.map(node => {
        if (node.component_id === parentId) {
          return { ...node, children: (node.children || []).filter((c: any) => c.line_id !== item.line_id) };
        }
        return node;
      }));
    }
    setUnallocated(prev => [...prev, item]);
  };

  const handleApproveBom = async () => {
    setIsSubmitting(true);
    try {
      const payload = {
        direct_materials: directMaterials.map(item => ({
          line_id: item.line_id,
          component_id: item.component_id,
          level: item.level,
          qty_per_piece:
item.qty_per_piece ??
item.actual_consumption ??
item.per_piece_consumption ??
0,
          uom: item.uom
        })),
        hierarchy: hierarchy.map(wip => ({
          component_id: wip.component_id,
          sku: wip.sku,
          qty_per_unit: wip.qty_per_unit || 1,
          level: wip.level || 2,
          uom: wip.uom,
          children: (wip.children || []).map((child: any) => ({
            line_id: child.line_id,
            component_id: child.component_id,
            level: child.level,
            qty_per_piece:
child.qty_per_piece ??
child.actual_consumption ??
child.per_piece_consumption ??
0,
            uom: child.uom
          }))
        }))
      };
      await ManufacturingPlanService.approveBOMBifurcation(Number(ticketLinkId), payload);
      toast.success("BOM Classification Saved!");
      router.push('/worker-task-master/mfg_dashboard_sku');
    } catch (error: any) {
      toast.error(error?.body?.error || "Approval Failed");
    } finally {
      setIsSubmitting(false);
    }
  };
  

  const [isTallySubmitting, setIsTallySubmitting] = useState(false);

  const handleMarkTallyComplete = async () => {
    setIsTallySubmitting(true);
    try {
      const response = await ManufacturingPlanService.approveTallyEntry(Number(ticketLinkId));
      if (response) {
        toast.success("Tally Entry Confirmed & Master Product Updated!");
        router.push('/worker-task-master/mfg_dashboard_sku');
      }
    } catch (error: any) {
        toast.error(error?.body?.error || "Failed to update Tally status");
    } finally {
        setIsTallySubmitting(false);
    }
  };

  return (
    <div className="p-6 flex flex-col gap-6 bg-[#f9fafb] min-h-screen">
      
      {/* HEADER */}
      <header className="flex justify-between items-center bg-white p-6 rounded-[2.5rem] shadow-sm border border-slate-200">
        <div className="flex items-center gap-6">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => router.push('/worker-task-master/mfg_dashboard_sku')}
            className="hover:bg-slate-100 rounded-full h-12 w-12 flex items-center justify-center border border-slate-200 transition-all active:scale-95 flex-shrink-0"
          >
            <ArrowLeft size={20} className="text-slate-600" />
          </Button>
          <div className="h-16 w-16 rounded-2xl overflow-hidden border bg-slate-50 flex-shrink-0 relative">
            <img src={mainSku.image_url || undefined} alt="" className="h-full w-full object-cover" />
            {mainSku.is_approved && (
              <div className="absolute inset-0 bg-emerald-500/10 flex items-center justify-center">
                <Lock size={20} className="text-emerald-600" />
              </div>
            )}
          </div>
          <div>
            <div className="flex items-center gap-4">
                <h1 className="text-2xl font-black text-slate-900 tracking-tight uppercase leading-none">
                    {mainSku.sku} <span className="text-slate-400 font-medium text-lg">/ #{ticketLinkId}</span>
                </h1>
                {mainSku.is_approved && (
                    <Badge className="bg-emerald-100 text-emerald-700 border-emerald-200 uppercase text-[10px] font-black px-3 py-1">Confirmed BOM</Badge>
                )}
            </div>
            <p className="text-[11px] font-bold text-indigo-600 mt-2 uppercase tracking-widest">
                Planned Qty: {mainSku.batch_planned_qty} {mainSku.uom}
            </p>
          </div>
        </div>
        {!mainSku.is_approved && (
          <Button 
            disabled={isSubmitting}
            onClick={handleApproveBom}
            className="bg-emerald-600 hover:bg-emerald-700 h-14 px-10 rounded-2xl font-black uppercase tracking-widest shadow-lg shadow-emerald-100 flex gap-2"
          >
            {isSubmitting ? <Loader2 className="animate-spin" /> : <Save size={20} />}
            {isSubmitting ? "Processing..." : "Approve & Lock BOM"}
          </Button>
        )}

        {mainSku.is_approved && (
          <Button 
                    disabled={isTallySubmitting}
                    onClick={handleMarkTallyComplete}
                    className="bg-indigo-600 hover:bg-indigo-700 h-14 px-8 rounded-2xl font-black uppercase tracking-widest shadow-lg shadow-indigo-100 transition-all active:scale-95 flex gap-2"
                >
                    {isTallySubmitting ? <Loader2 className="animate-spin" /> : <Save size={18} />}
                    {isTallySubmitting ? "Updating...": "Mark Tally Done"}
          </Button>
        )}
      </header>

      <main className="grid grid-cols-12 gap-8 h-[78vh]">
        
        {/* LEFT: POOL (PRAHLAD'S SIDE) */}
        <section className="col-span-5 bg-slate-950 rounded-[2.5rem] p-8 shadow-2xl flex flex-col overflow-hidden border border-slate-800">
          <div className="flex justify-between items-center mb-8">
            <h3 className="text-[12px] font-black text-indigo-400 uppercase tracking-[0.2em]">Scanned Pool (Extras)</h3>
            <Badge className="bg-indigo-600 text-white border-none">{unallocated.length} Items</Badge>
          </div>

          {/* MANUAL SKU ADD */}
<div className="mb-6 space-y-3">

  <div className="relative">
    <Input
      value={manualSkuSearch}
      onChange={(e) => setManualSkuSearch(e.target.value)}
      placeholder="Search SKU manually..."
      className="bg-slate-900 border-slate-700 text-white"
    />

    {isManualSearching && (
      <Loader2
        size={16}
        className="animate-spin absolute right-3 top-3 text-indigo-400"
      />
    )}
  </div>

  {manualSkuResults.length > 0 && (
    <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden max-h-64 overflow-y-auto">

      {manualSkuResults.map((res) => (
        <div
          key={res.id}
          className="p-3 border-b border-slate-800 flex items-center gap-3"
        >

          <img
            src={res.image_url || undefined}
            className="h-10 w-10 rounded-lg object-cover border border-slate-700"
          />

          <div className="flex-1">
            <p className="text-white text-sm font-black uppercase">
              {res.sku}
            </p>
          </div>

          <Input
            type="number"
            placeholder="Qty"
            className="w-20 h-9 bg-black border-slate-700 text-white"
            value={manualQty[res.id] || ""}
            onChange={(e) =>
              setManualQty(prev => ({
                ...prev,
                [res.id]: Number(e.target.value)
              }))
            }
          />

          <Button
            size="sm"
            onClick={() => handleManualSkuAdd(res)}
          >
            Add
          </Button>
        </div>
      ))}

    </div>
  )}

</div>

{/* PREVIOUS BOM REFERENCE */}
<div className="mb-6">

  <div className="flex justify-between items-center mb-3">
    <h4 className="text-[10px] font-black text-amber-400 uppercase tracking-widest">
      Previous Approved BOM
    </h4>

    {isLoadingPreviousBom && (
      <Loader2 size={14} className="animate-spin text-amber-400" />
    )}
  </div>

  <div className="space-y-2 max-h-56 overflow-y-auto">

    {previousBom.map((item) => (

      <div
        key={item.component_id}
        className="p-3 rounded-2xl bg-slate-900 border border-slate-800 flex items-center justify-between"
      >

        <div className="flex items-center gap-3">

          <img
            src={item.image_url || undefined}
            className="h-10 w-10 rounded-xl border border-slate-700"
          />

          <div>
            <p className="text-white text-sm font-black uppercase">
              {item.sku}
            </p>

            <p className="text-[10px] text-slate-400">
              {item.qty_per_piece} {item.uom}
            </p>
          </div>

        </div>

        <Button
          size="sm"
          variant="secondary"
          onClick={() => {

            const newItem = {
              line_id: `prev_${Date.now()}`,
              component_id: item.component_id,
              sku: item.sku,
              image_url: item.image_url,
              scanned_qty: item.qty_per_piece,
              actual_consumption: item.qty_per_piece,
              per_piece_consumption: item.qty_per_piece,
              uom: item.uom,
              parent_id: null,
              is_manual: true
            };

            setUnallocated(prev => [...prev, newItem]);

            toast.success(`${item.sku} added`);
          }}
        >
          Add
        </Button>

      </div>
    ))}

  </div>
</div>
          
          <div className="flex-1 overflow-y-auto space-y-4 pr-2 custom-scrollbar">
            {unallocated.map((item) => {
              const availableQty = item.per_piece_consumption || item.scanned_qty || 0;
              const currentSplit = splitQty[item.line_id] !== undefined ? splitQty[item.line_id] : availableQty;
              return (
              <div key={item.line_id} className="p-5 bg-slate-900 border border-slate-800 rounded-3xl flex flex-col gap-4 group">
                <div className="flex gap-4">
                  <div className="h-14 w-14 rounded-2xl bg-black border border-slate-800 overflow-hidden flex-shrink-0">
                    <img src={item.image_url || undefined} alt="" className="h-full w-full object-cover opacity-80" />
                  </div>
                  <div className="flex-1">
                    <div className="flex flex-col gap-1 items-start">
                      <p className="font-mono font-black text-white text-md tracking-tighter uppercase leading-none">{item.sku}</p>
                      {item.is_manual && <Badge className="bg-emerald-500/20 text-emerald-400 border-emerald-500/30 text-[9px] uppercase px-1 py-0 h-4 leading-none">Manual</Badge>}
                      {!item.is_manual && item.line_id?.toString().startsWith('prev') && <Badge className="bg-amber-500/20 text-amber-400 border-amber-500/30 text-[9px] uppercase px-1 py-0 h-4 leading-none">Prev BOM</Badge>}
                      {!item.is_manual && !item.line_id?.toString().startsWith('prev') && <Badge className="bg-indigo-500/20 text-indigo-400 border-indigo-500/30 text-[9px] uppercase px-1 py-0 h-4 leading-none">Scanned</Badge>}
                    </div>
                    <p className="text-[14px] font-black text-indigo-400 mt-2 leading-none">Available: {availableQty} <span className="text-[10px] text-slate-500 uppercase">{item.uom}</span></p>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 pt-3 border-t border-slate-800">
                  <div className="flex items-center justify-between">
                    <p className="text-[9px] font-black text-slate-600 uppercase tracking-widest ml-1">Qty to Assign:</p>
                    <input 
                      type="number" 
                      className="w-20 h-8 bg-slate-950 border border-slate-700 rounded-lg text-white text-xs px-2 text-center focus:border-indigo-500 outline-none"
                      value={currentSplit === 0 && splitQty[item.line_id] === 0 ? '' : currentSplit}
                      onChange={(e) => setSplitQty(prev => ({ ...prev, [item.line_id]: e.target.value === '' ? 0 : parseFloat(e.target.value) }))}
                      max={availableQty}
                      step="any"
                    />
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button onClick={() => handleAllocate(item, mainSku.id)} className="flex-1 bg-slate-800 hover:bg-indigo-600 text-white text-[10px] font-black py-2 rounded-xl transition-colors border border-slate-700 uppercase">Main FG</button>
                    {hierarchy.map(wip => (
                      <button key={wip.component_id} onClick={() => handleAllocate(item, wip.component_id)} className="flex-1 bg-slate-800 hover:bg-emerald-600 text-white text-[10px] font-black py-2 rounded-xl transition-colors border border-slate-700 truncate px-2 uppercase">{wip.sku}</button>
                    ))}
                  </div>
                </div>
              </div>
            )})}
          </div>
        </section>

        {/* RIGHT: STRUCTURE (MASTER BIFURCATION) */}
        <section className="col-span-7 bg-white border border-slate-200 rounded-[2.5rem] p-8 shadow-sm flex flex-col overflow-hidden">
          <div className="flex justify-between items-center mb-8">
            <h3 className="text-[12px] font-black text-slate-400 uppercase tracking-[0.2em]">Target Structure</h3>
            
            {!mainSku.is_approved && (
              <div className="relative w-80">
                  <PackagePlus className="absolute left-4 top-3.5 text-slate-400" size={18} />
                  <Input className="pl-12 h-12 rounded-2xl bg-slate-50 border-slate-200" placeholder="Add Sub-Assembly..." value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} />
                  {isSearching && <Loader2 className="absolute right-4 top-3.5 animate-spin text-indigo-500" size={18} />}
                  {searchResults.length > 0 && (
                      <div className="absolute z-50 w-full mt-3 bg-white border border-slate-100 rounded-3xl shadow-2xl overflow-hidden max-h-60 overflow-y-auto">
                          {searchResults.map(res => (
                              <div key={res.id} className="p-4 hover:bg-indigo-50 cursor-pointer flex items-center gap-4 border-b last:border-0" onClick={() => {
                                  setHierarchy([...hierarchy, { component_id: res.id, sku: res.sku, image_url: res.image_url, qty_per_unit: 1, uom: res.unit_of_measure, level: 2, children: [] }]);
                                  setSearchQuery("");
                                  setSearchResults([]);
                              }}>
                                  <div className="h-10 w-10 rounded-xl bg-slate-100 border"><img src={res.image_url || undefined} className="h-full w-full object-cover rounded-lg" /></div>
                                  <span className="font-black text-sm text-slate-800 uppercase">{res.sku}</span>
                                  <Plus size={16} className="ml-auto text-indigo-500" />
                              </div>
                          ))}
                      </div>
                  )}
              </div>
            )}
          </div>

          <div className="flex-1 overflow-y-auto pr-4 space-y-6 custom-scrollbar">
            
            {/* LEVEL 1: DIRECT TO MAIN */}
            <div className="bg-indigo-50/30 border border-indigo-100 rounded-[2rem] p-6">
                <h4 className="font-black text-indigo-900 text-[10px] uppercase tracking-widest mb-4 flex items-center gap-2"><Box size={14}/> Components in {mainSku.sku}</h4>
                <div className="grid gap-2">
                    {directMaterials.map((item) => (
                        <StructureRow 
                          key={item.line_id} 
                          item={item} 
                          isLocked={mainSku.is_approved}
                          onRemove={() => handleDeallocate(item, true)} 
                          onEdit={(val) => setDirectMaterials(prev => prev.map(m => m.line_id === item.line_id ? { ...m, actual_consumption: parseFloat(val) } : m))} 
                        />
                    ))}
                </div>
            </div>

            {/* LEVEL 2: WIP SUB-ASSEMBLIES */}
            {hierarchy.map((node) => (
              <div key={node.component_id} className="border border-slate-100 rounded-[2rem] overflow-hidden bg-white shadow-sm hover:border-emerald-200 transition-all">
                <div className="p-5 bg-slate-50/50 border-b border-slate-100 flex justify-between items-center">
                    <div className="flex items-center gap-4">
                        <div className="h-12 w-12 rounded-xl bg-white border overflow-hidden">
                          <img src={node.image_url || undefined} className="h-full w-full object-cover" />
                        </div>
                        <div>
                            <p className="font-black text-slate-800 text-md uppercase leading-none tracking-tight">{node.sku}</p>
                            <span className="text-[9px] font-black text-emerald-600 uppercase mt-1 italic tracking-widest">WIP Sub-Assembly</span>
                        </div>
                    </div>
                    <div className="flex items-center gap-4">
                        <div className="flex items-center gap-2 bg-white px-3 py-1 rounded-full border border-slate-200">
                           <span className="text-[9px] font-black text-slate-400 uppercase tracking-tighter">Usage:</span>
                           {mainSku.is_approved ? (
                             <span className="text-[12px] font-black text-emerald-600">{node.qty_per_piece ?? node.qty_per_unit ?? 0}</span>
                           ) : (
                             <input type="number" className="w-12 text-[12px] font-black text-emerald-600 outline-none" value={node.qty_per_piece ?? node.qty_per_unit ?? 0} onChange={(e) => {
                                 const val = e.target.value;
                                 setHierarchy(prev => prev.map(h => h.component_id === node.component_id ? {...h, qty_per_unit: parseFloat(val) || 0} : h));
                             }} />
                           )}
                        </div>
                        {!mainSku.is_approved && (
                          <Button variant="ghost" size="icon" className="text-slate-300 hover:text-rose-500 rounded-full" onClick={() => setHierarchy(hierarchy.filter(h => h.component_id !== node.component_id))}><X size={16} /></Button>
                        )}
                    </div>
                </div>
                <div className="p-5 grid gap-2 bg-white">
                    {(node.children || []).map((child: any) => (
                         <StructureRow 
                           key={child.line_id || child.component_id} 
                           item={child} 
                           isLocked={mainSku.is_approved}
                           onRemove={() => handleDeallocate(child, false, node.component_id)} 
                           onEdit={(val) => setHierarchy(prev => prev.map(h => h.component_id === node.component_id ? { ...h, children: h.children.map((c: any) => c.line_id === child.line_id ? { ...c, actual_consumption: parseFloat(val) } : c) } : h))} 
                         />
                    ))}
                </div>
              </div>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}

function StructureRow({ item, isLocked, onRemove, onEdit }: { item: any, isLocked: boolean, onRemove: () => void, onEdit: (v: string) => void }) {
    return (
        <div className="flex items-center justify-between p-4 bg-white border border-slate-100 rounded-2xl shadow-sm hover:shadow-md transition-all group/row animate-in fade-in slide-in-from-left-2">
            <div className="flex items-center gap-4">
                <div className="h-10 w-10 rounded-xl overflow-hidden border bg-slate-50 p-0.5 flex-shrink-0">
                    <img src={item.image_url || undefined} className="h-full w-full object-cover" />
                </div>
                <div>
                    <span className="text-[13px] font-black text-slate-800 uppercase tracking-tight leading-none">{item.sku}</span>
                    {isLocked && <p className="text-[9px] font-bold text-slate-400 uppercase mt-1">Standard: {item.qty_per_piece || item.qty_per_unit} {item.uom}</p>}
                </div>
            </div>
            
            <div className="flex items-center gap-4">
                <div className="flex items-center bg-slate-50 rounded-xl px-3 py-1 border focus-within:border-indigo-400 transition-all">
                    {!isLocked && <Edit3 size={12} className="text-slate-300 mr-2" />}
                    {isLocked ? (
                        <span className="w-16 bg-transparent h-8 flex items-center text-[13px] font-black text-slate-700">{item.qty_per_piece ?? item.qty_per_unit ?? 0}</span>
                    ) : (
                        <input 
                          type="number"
                          className="w-16 bg-transparent h-8 text-[13px] font-black text-slate-700 outline-none"
                          value={item.actual_consumption ?? item.scanned_qty ?? 0}
                          onChange={(e) => onEdit(e.target.value)}
                        />
                    )}
                    <span className="text-[9px] font-bold text-slate-400 uppercase ml-1">{item.uom || 'PCS'}</span>
                </div>
                {!isLocked && (
                    <Button onClick={onRemove} variant="ghost" size="icon" className="h-8 w-8 text-slate-300 hover:text-rose-500 rounded-full opacity-0 group-hover:opacity-100 transition-opacity"><X size={16} /></Button>
                )}
            </div>
        </div>
    );
}