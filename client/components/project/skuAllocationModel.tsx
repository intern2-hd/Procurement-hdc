"use client";

import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

import { useEffect, useMemo, useState } from "react";
import { TicketServices } from "@/middleware/services/project-house/ticketServices";
import { ProductBomingService } from "@/middleware/services/product-master/ProductBomingService"
import { toast } from "sonner";
import { useGlobalCapacity } from "../ui/GlobalSkusCapacity"; // 👈 IMPORT THE HOOK

import { Tooltip, TooltipTrigger, TooltipContent, TooltipProvider } from "@/components/ui/tooltip";
import { TooltipPortal } from "@radix-ui/react-tooltip";

import { Package, X, Loader2, ChevronDown, ChevronRight, CornerDownRight, Send, Badge } from "lucide-react";
import React from "react";
import { ManufacturingPlanService } from "@/middleware/services/mfg_plan/mfg_plan_services";
import { useQuery } from "@tanstack/react-query";
import { Label } from "recharts";



// Interface definitions (assuming they are globally available or imported)
interface AllocationSku {
    sku_id: number;
    sku_name: string;
    parent_qty: number;
    inventory: number; // This is the old inventory, now potentially overridden by global capacity
    sub_ticket_allocations: Map<number, number>; // Original map for sub-ticket allocations
    commitments_detail: any[] | null;
    bom_data?: any[];
}
interface TicketAndSubTickets {
    project_id: number;
    project_name: string;
    assigned_department: string;
    owner_id: number | null;
    skus?: any[]; // For pre-filling existing allocations
}
interface Product {
    id: number;
    image_url: string | null;
    sku?: string;
}
interface User {
    id: number;
    name: string;
    email: string;
}
interface SkuQty {
    sku_id: number;
    qty: number;
}

interface SkuAllocationModalProps {
    open: boolean;
    onClose: () => void;
    data: AllocationSku[];
    mainTicket: TicketAndSubTickets;
    subTickets: TicketAndSubTickets[];
    allSkus: Product[];
    onRefresh?: () => void;
    skuLookup: (skuId: number, fallbackName?: string) => string;
    allUsers: User[];
}

const getUserName = (id: number | null, allUsers: User[]) => {
    // Re-use the helper from SubProjectDetails
    if (!id) return "Unassigned";
    const user = allUsers.find((u) => u.id === id);
    return user?.name || user?.email?.split("@")[0] || `User#${id}`;
};

const DEPARTMENT_COLUMNS = [
    'wh-inventory', // Column 3
    'production', // Column 4
    'procurement', // Column 5
];



/**
 * Calculates commitment totals for specific departments from an array of commitment details.
 * NOTE: The logic provided only aggregates from the 'commitments_detail' of the main ticket SKU.
 * This function will be reused to parse the `globalCommitments` from the hook if that data structure is the same.
 */
const calculateDeptCommitments = (commitments: any[] | null) => {
    const deptCommitments: Record<string, { requested: number; completed: number }> = {};
    
    // 1. Initialize commitment counters
    DEPARTMENT_COLUMNS.forEach(dept => {
        deptCommitments[dept] = { requested: 0, completed: 0 };
    });

    // 2. Aggregate quantities
    if (!commitments || commitments.length === 0) return deptCommitments;
    
    commitments.forEach(item => {
        const department = item.assigned_department?.toLowerCase();

        if (DEPARTMENT_COLUMNS.includes(department)) {
            // Summing up requested and completed quantities directly
            deptCommitments[department].requested += item.requested_qty || 0;
            deptCommitments[department].completed += item.completed_qty || 0;
        }
    });

    return deptCommitments;
};

/**
 * Modal for managing SKU quantity allocation from the Parent Ticket to Sub-Tickets.
 */
export const SkuAllocationModal: React.FC<SkuAllocationModalProps> = ({
    open,
    onClose,
    data,
    mainTicket,
    subTickets,
    allSkus,
    onRefresh,
    skuLookup,
    allUsers,
}) => {
    // 👇 INTEGRATE THE GLOBAL CAPACITY HOOK
    const { globalSkuSummaryMap, isLoading: isGlobalLoading, error: globalError, getSkuCapacity } = useGlobalCapacity();

    // Map<unique_id_string, Map<sub_ticket_id, qty>>
    const [allocations, setAllocations] = useState<Map<string, Map<number, number>>>(new Map()); 
    const [isSubmitting, setIsSubmitting] = useState(false);

    const [bomMap, setBomMap] = useState<Map<number, any[]>>(new Map());
    const [isBomLoading, setIsBomLoading] = useState(false);
    const [expandedParents, setExpandedParents] = useState<Set<number>>(new Set());

    const [isSyncDialogOpen, setIsSyncDialogOpen] = useState(false);
    const [selectedPlanId, setSelectedPlanId] = useState<string>("");
    const [newPlanName, setNewPlanName] = useState("");

    const [isSyncBarDismissed, setIsSyncBarDismissed] = useState(false);

    const toggleParent = (skuId: number) => {
        const next = new Set(expandedParents);
        if (next.has(skuId)) next.delete(skuId);
        else next.add(skuId);
        setExpandedParents(next);
    };



    const fetchAllBoms = async () => {
        setIsBomLoading(true);
        try {
            const newBomMap = new Map();
            const promises = data.map(async (parentSku) => {
                try {
                    const response = await ProductBomingService.getNewBomingByProductId(parentSku.sku_id);
                    if (response && Array.isArray(response)) {
                        newBomMap.set(parentSku.sku_id, response);
                    }
                } catch (err) {
                    console.error(`No BOM found for SKU ${parentSku.sku_id}`);
                }
            });

            await Promise.all(promises);
            setBomMap(newBomMap);
        } finally {
            setIsBomLoading(false);
        }
    };
    
    // 🗓️ Fetch Open Plans for the Production Shortcut
   const { data: openPlans = [] } = useQuery({
        queryKey: ["open-mfg-plans"],
        queryFn: () => ManufacturingPlanService.listOpenPlans().then(res => res.filter((p: any) => p.status !== "Closed")),
        enabled: open
    });

    // Extract all production allocations for the "Sync Bar"
const [updateTick, setUpdateTick] = useState(0);

const productionAllocations = useMemo(() => {

    if (isSyncBarDismissed) return [];

    const list: { 
        sku_id: number; 
        qty: number; 
        sku_name: string; 
        ticket_id: number;
        is_sub_component?: boolean;
        parent_sku_name?: string;
    }[] = [];
    
    subTickets.forEach(subT => {
        // Only look at Production department sub-tickets
        if (subT.assigned_department?.toLowerCase() === 'production') {
            data.forEach(sku => {
                // --- A. Check Parent SKU Allocation ---
                const parentKey = `parent-${sku.sku_id}`;
                const parentQty = allocations.get(parentKey)?.get(subT.project_id) || 0;
                
                if (parentQty > 0) {
                    list.push({ 
                        sku_id: sku.sku_id, 
                        qty: parentQty, 
                        sku_name: sku.sku_name,
                        ticket_id: subT.project_id 
                    });
                }

                // --- B. Check Sub-Component (BOM) Allocations ---
                const components = bomMap.get(sku.sku_id) || [];
                components.forEach((bomItem) => {
                    const uniqueBomKey = `bom-${bomItem.id}-${sku.sku_id}`;
                    // Use .get() - if this is empty, the logic won't run
                    const bomQty = allocations.get(uniqueBomKey)?.get(subT.project_id) || 0;

                    if (bomQty > 0) {
                        const componentId = allSkus.find(s => s.sku?.trim() === bomItem.sku?.trim())?.id || bomItem.id;
                        list.push({
                            sku_id: componentId,
                            qty: bomQty,
                            sku_name: bomItem.sku,
                            ticket_id: subT.project_id,
                            is_sub_component: true,
                            parent_sku_name: sku.sku_name
                        });
                    }
                });
            });
        }
    });
    return list;
}, [allocations, subTickets, data, bomMap, allSkus,updateTick,isSyncBarDismissed]);



    
   const handleBatchSync = async () => {
    if (!selectedPlanId && !newPlanName) return toast.error("Please select a plan or enter a name");
    
    setIsSubmitting(true);
    try {
        const payload = {
            plan_name: newPlanName,
            plan_month: new Date().getMonth() + 1,
            plan_year: new Date().getFullYear(),
            items: productionAllocations.map(i => ({
                sku_id: i.sku_id,
                qty: i.qty,
                ticket_id: i.ticket_id, // 👈 Successfully passed from the memo above
                remark: `Synced from Ticket #${i.ticket_id}`
            }))
        };

        if (!selectedPlanId) {
            // New Plan Flow
            await ManufacturingPlanService.createPlan(payload);
        } else {
            // Existing Plan Flow
            await ManufacturingPlanService.updatePlanItems(Number(selectedPlanId), payload);
        }

        toast.success("Production Successfully Synced & Linked");
        setIsSyncDialogOpen(false);
         
    } catch (e) {
        console.error("Sync Error:", e);
        toast.error("Sync failed");
    } finally {
        setIsSubmitting(false);
    }
};


    useEffect(() => {
        if (open && data.length > 0) {
            fetchAllBoms();
        }
    }, [open, data]);

    // Initialize state when data changes (when modal is opened/data refreshed)
    useEffect(() => {
    if (open && data.length > 0) {
        const newAllocations = new Map<string, Map<number, number>>();
        
        data.forEach(sku => {
            const subMap = new Map<number, number>();
            const parentKey = `parent-${sku.sku_id}`;
            
            // 1. Load Existing DB Allocations first
            if (sku.sub_ticket_allocations) {
                if (sku.sub_ticket_allocations instanceof Map) {
                    sku.sub_ticket_allocations.forEach((qty, subTId) => subMap.set(subTId, qty));
                } else if (Array.isArray(sku.sub_ticket_allocations)) {
                    sku.sub_ticket_allocations.forEach(([subTId, qty]) => subMap.set(subTId, qty));
                }
            }

            // 2. 🔥 FORCE AUTO-FILL WH-PACKAGING
            subTickets.forEach(subT => {
                if (subT.assigned_department?.toLowerCase() === 'wh-packaging') {
                    // Only fill if it's currently 0 or empty to avoid overwriting user changes
                    const currentVal = subMap.get(subT.project_id);
                    if (!currentVal || currentVal === 0) {
                        subMap.set(subT.project_id, sku.parent_qty);
                    }
                }
            });

            newAllocations.set(parentKey, subMap);
        });

        subTickets.forEach(subT => {
            (subT.skus || []).forEach(ts => {
                if (!data.some(p => p.sku_id === ts.sku_id)) {
                    bomMap.forEach((components, parentSkuId) => {
                        const match = components.find(c => (allSkus.find(s => s.sku?.trim() === c.sku?.trim())?.id === ts.sku_id));
                        if (match) {
                            const uniqueBomKey = `bom-${match.id}-${parentSkuId}`;
                            if (!newAllocations.has(uniqueBomKey)) newAllocations.set(uniqueBomKey, new Map());
                            newAllocations.get(uniqueBomKey)!.set(subT.project_id, ts.qty);
                        }
                    });
                }
            });
        });

        setAllocations(newAllocations);
    }
}, [open, data, subTickets, bomMap]); // Add all dependencies

   const handleQtyChange = (uniqueKey, ticketId, value) => {
    const numValue = parseFloat(value) || 0;
    
    // 1. Create a shallow copy of the top-level Map
    const nextAllocations = new Map(allocations);
    
    // 2. Get or create the inner Map for this SKU/BOM
    const innerMap = new Map(nextAllocations.get(uniqueKey) || []);
    
    // 3. Set the new quantity
    innerMap.set(ticketId, numValue);
    
    // 4. Update the top-level Map
    nextAllocations.set(uniqueKey, innerMap);
    
    // 5. Update State (This changes the reference, triggering the useMemo)
    setAllocations(nextAllocations);
    setUpdateTick(prev => prev + 1); // Optional: if using the tick method
};

    const calculateTotalAllocated = (uniqueKey: string) => {
        let total = 0;
        allocations.get(uniqueKey)?.forEach(qty => {
            total += qty;
        });
        return total;
    };

    const getSkuImage = (skuId: number): string | null => {
        const product = allSkus.find((sku) => sku.id === skuId);
        return product?.image_url || null;
    };

    const handleSubmit = async () => {
        setIsSubmitting(true);
        try {
            const updatesBySubTicket = new Map<number, SkuQty[]>();

            allocations.forEach((subTicketMap, uniqueKey) => {
                const parts = uniqueKey.split("-");
                let actualSkuId: number = 0;

                if (parts[0] === "parent") {
                    actualSkuId = parseInt(parts[1]);
                } else {
                    // For BOM, find the correct product ID from the master list using the SKU name in bomMap
                    const recordId = parseInt(parts[1]);
                    bomMap.forEach((components) => {
                        const match = components.find(c => c.id === recordId);
                        if (match) {
                            actualSkuId = allSkus.find(s => s.sku?.trim() === match.sku?.trim())?.id || 0;
                        }
                    });
                }

                if (actualSkuId === 0) return;

                subTicketMap.forEach((qty, subTId) => {
                    if (qty >= 0) { 
                        if (!updatesBySubTicket.has(subTId)) {
                            updatesBySubTicket.set(subTId, []);
                        }
                        updatesBySubTicket.get(subTId)?.push({ sku_id: actualSkuId, qty: qty });
                    }
                });
            });

            const updatePromises = Array.from(updatesBySubTicket.entries()).map(([subTId, skus]) => {
                return TicketServices.updateTicketSkus(subTId, skus);
            });

            await Promise.all(updatePromises);
            toast.success("✅ SKU allocations updated successfully.");
            onClose();
            if (onRefresh) onRefresh();

        } catch (error) {
            console.error("❌ Submission Error:", error);
            toast.error("❌ Failed to update allocations.");
        } finally {
            setIsSubmitting(false);
        }
    };
    
    if (isGlobalLoading) {
        return (
            <Dialog open={open}>
                <DialogContent className="max-w-md p-6 flex flex-col items-center justify-center">
                    <Loader2 className="h-8 w-8 animate-spin text-purple-600" />
                    <p className="mt-4 text-gray-700">Loading global SKU capacity...</p>
                </DialogContent>
            </Dialog>
        );
    }
    
    if (globalError) {
        return (
            <Dialog open={open} onOpenChange={onClose}>
                <DialogContent className="max-w-md p-6">
                    <DialogHeader>
                        <DialogTitle className="text-red-600">Capacity Load Error</DialogTitle>
                    </DialogHeader>
                    <p className="text-gray-700">{globalError}</p>
                    <DialogFooter>
                        <Button onClick={onClose} variant="outline">Close</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        );
    }

    return (
        <Dialog open={open} onOpenChange={onClose}>
            <DialogContent className="max-w-7xl h-[90vh] flex flex-col p-0">
                <DialogHeader className="p-4 border-b dark:border-gray-700">
                    <DialogTitle className="text-xl font-bold flex items-center">
                        <Package className="mr-2 h-6 w-6 text-purple-500" /> 
                        Manage SKU Allocation for "{mainTicket.project_name}"
                    </DialogTitle>
                    <p className="text-sm text-gray-500 dark:text-gray-400">
                        Allocate parent quantities and manually add BOM components to sub-tickets. Global stock is context-aware for all components.
                    </p>
                </DialogHeader>

                <div className="flex-grow overflow-y-auto max-h-[70vh]">
                    <div className="relative w-full">
                        <table className="w-full border-collapse text-sm">
                            <thead>
                                <tr className="sticky top-0 z-50 bg-gray-100 dark:bg-gray-800 border-b">
                                    <th className="w-[200px] sticky left-0 top-0 z-50 bg-gray-100 dark:bg-gray-800 border-r h-12 px-4 text-left align-middle font-medium">
                                        SKU / Image
                                    </th>
                                    <th className="sticky top-0 z-40 bg-gray-100 dark:bg-gray-800 h-12 px-4 text-center font-medium">
                                        Global Inventory Stock
                                    </th>
                                    <th className="sticky top-0 z-40 bg-blue-50 dark:bg-blue-950/50 border-l border-r h-12 px-4 text-center font-bold text-blue-700 dark:text-blue-300">
                                        Parent Required Qty
                                    </th>
                                    <th className="sticky top-0 z-40 bg-yellow-50 dark:bg-yellow-950/50 border-l border-r text-center min-w-[120px] h-12 px-4 font-medium">
                                        WH-Inventory
                                        <div className="text-xs text-gray-500">(Comp / Req)</div>
                                    </th>
                                    <th className="sticky top-0 z-40 bg-red-50 dark:bg-red-950/50 border-l border-r text-center min-w-[120px] h-12 px-4 font-medium">
                                        Production
                                        <div className="text-xs text-gray-500">(Comp / Req)</div>
                                    </th>
                                    <th className="sticky top-0 z-40 bg-green-50 dark:bg-green-950/50 border-l border-r text-center min-w-[120px] h-12 px-4 font-medium">
                                        Procurement
                                        <div className="text-xs text-gray-500">(Comp / Req)</div>
                                    </th>
                                    {subTickets.map((subT) => (
                                        <th key={subT.project_id} className="sticky top-0 z-40 bg-gray-100 dark:bg-gray-800 text-center border-l border-r min-w-[150px] h-12 px-4 font-semibold">
                                            <div className="flex flex-col text-sm font-semibold">
                                                <span>Sub-Ticket #{subT.project_id}</span>
                                                <span className="text-xs text-gray-500 truncate max-w-[140px]">{subT.project_name}</span>
                                                <span className="text-xs text-gray-500">Dept: {subT.assigned_department}</span>
                                                <span className="text-xs text-green-600">Owner: {getUserName(subT.owner_id, allUsers)}</span>
                                            </div>
                                        </th>
                                    ))}
                                </tr>
                            </thead>

                            <tbody>
                                <TooltipProvider>
                                    {data.map((sku) => {
                                        const parentKey = `parent-${sku.sku_id}`;
                                        const isOverAllocated = calculateTotalAllocated(parentKey) > sku.parent_qty;
                                        const imageUrl = getSkuImage(sku.sku_id);
                                        const hasImage = !!imageUrl;
                                        const globalSku = getSkuCapacity(sku.sku_id);
                                        const deptCommitments = calculateDeptCommitments(globalSku?.commitments_detail || sku.commitments_detail || []);
                                        const inventoryStock = globalSku?.available_stock ?? sku.inventory;
                                        
                                        const components = bomMap.get(sku.sku_id) || [];
                                        const isExpanded = expandedParents.has(sku.sku_id);

                                        return (
                                            <React.Fragment key={sku.sku_id}>
                                                <tr className={`border-b transition-colors ${isOverAllocated ? "bg-red-50/50 dark:bg-red-950/50" : "hover:bg-muted/50"}`}>
                                                    <td className="sticky left-0 z-20 bg-white dark:bg-gray-900 border-r min-w-[200px] p-4 align-middle">
                                                        <div className="flex items-center space-x-2">
                                                            {components.length > 0 && (
                                                                <Button variant="ghost" size="icon" className="h-6 w-6 p-0" onClick={() => toggleParent(sku.sku_id)}>
                                                                    {isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                                                                </Button>
                                                            )}
                                                            {hasImage ? (
                                                                <Tooltip>
                                                                    <TooltipTrigger asChild><img src={imageUrl!} alt={sku.sku_name} className="w-8 h-8 rounded object-cover cursor-zoom-in" /></TooltipTrigger>
                                                                    <TooltipPortal><TooltipContent side="right" className="p-1 max-w-lg bg-white dark:bg-gray-800 border dark:border-gray-700 rounded-md shadow-xl"><img src={imageUrl!} alt={sku.sku_name} className="w-[350px] h-auto rounded object-contain" /></TooltipContent></TooltipPortal>
                                                                </Tooltip>
                                                            ) : <div className="w-8 h-8 rounded bg-gray-200 dark:bg-gray-700 flex items-center justify-center text-gray-500 text-xs"><Package size={16} /></div>}
                                                            <span className="font-medium text-sm">{sku.sku_name}</span>
                                                        </div>
                                                    </td>
                                                    <td className="text-center text-green-600 font-bold p-4">{inventoryStock}</td>
                                                    <td className="text-center bg-blue-50 dark:bg-blue-950/50 font-bold text-blue-700 dark:text-blue-300 border-l border-r p-4">{sku.parent_qty}</td>
                                                    <td className="text-center bg-yellow-50 dark:bg-yellow-950/50 border-l border-r font-medium text-sm p-4">{deptCommitments["wh-inventory"].completed} / {deptCommitments["wh-inventory"].requested}</td>
                                                    <td className="text-center bg-red-50 dark:bg-red-950/50 border-l border-r font-medium text-sm p-4">{deptCommitments["production"].completed} / {deptCommitments["production"].requested}</td>
                                                    <td className="text-center bg-green-50 dark:bg-green-950/50 border-l border-r font-medium text-sm p-4">{deptCommitments["procurement"].completed} / {deptCommitments["procurement"].requested}</td>
                                                    {subTickets.map((subT) => {
                                                const isPkg = subT.assigned_department?.toLowerCase() === 'wh-packaging';
                                                return (
                                                    <td key={subT.project_id} className={`p-3 border-l text-center ${isPkg ? 'bg-green-50/50' : ''}`}>
                                                        <Input 
                                                            type="number" 
                                                            className={`w-20 mx-auto text-center font-bold ${isPkg ? 'border-green-300 ring-green-200' : ''}`}
                                                            value={allocations.get(parentKey)?.get(subT.project_id) || ""}
                                                            onChange={(e) => handleQtyChange(parentKey, subT.project_id, e.target.value)}
                                                        />
                                                    </td>
                                                );
                                            })}
                                                </tr>

                                                {/* BOM ROWS */}
                                                {isExpanded && components.map((bomItem) => {
                                                    const uniqueBomKey = `bom-${bomItem.id}-${sku.sku_id}`;
                                                    
                                                    // LOOKUP THE REAL STOCK FOR THIS COMPONENT
                                                    const componentId = allSkus.find(s => s.sku?.trim() === bomItem.sku?.trim())?.id;
                                                    const componentGlobalData = componentId ? getSkuCapacity(componentId) : null;
                                                    const componentStock = componentGlobalData?.available_stock ?? "—";

                                                    return (
                                                        <tr key={uniqueBomKey} className="bg-slate-50 dark:bg-slate-800/50 border-b italic">
                                                            <td className="sticky left-0 z-20 bg-slate-50 dark:bg-slate-800/80 border-r p-2 pl-12 text-gray-500 align-middle">
                                                                <div className="flex items-center gap-2">
                                                                    <CornerDownRight size={14} className="text-gray-400" />
                                                                    <span className="text-[11px] truncate">{bomItem.sku}</span>
                                                                </div>
                                                            </td>
                                                            {/* BOM GLOBAL STOCK COLUMN */}
                                                            <td className="text-center text-green-700 font-medium text-xs p-2">
                                                                {componentStock}
                                                            </td>
                                                            <td className="text-center bg-blue-50/40 dark:bg-blue-900/10 text-[10px] text-gray-400 p-2">Ratio: {bomItem.quantity}</td>
                                                            <td colSpan={3} className="text-center text-[9px] uppercase tracking-widest text-gray-400 p-2">Manual Component Allocation</td>
                                                            {subTickets.map((subT) => (
                                                                <td key={subT.project_id} className="p-2 border-l border-r text-center">
                                                                    <Input type="number" min="0" placeholder="0" value={allocations.get(uniqueBomKey)?.get(subT.project_id) || ""} onChange={(e) => handleQtyChange(uniqueBomKey, subT.project_id, e.target.value)} className="w-16 h-8 text-[11px] mx-auto border-dashed border-gray-300" />
                                                                </td>
                                                            ))}
                                                        </tr>
                                                    );
                                                })}
                                            </React.Fragment>
                                        );
                                    })}
                                </TooltipProvider>
                            </tbody>
                        </table>
                    </div>

                    
                </div>

               {/* 🚀 FIXED ACTION BAR FOR PRODUCTION SYNC */}
{productionAllocations.length > 0 && (
    <div className="absolute bottom-20 left-1/2 -translate-x-1/2 z-[100] bg-slate-900 text-white px-10 py-5 rounded-3xl shadow-2xl flex items-center gap-8 border border-white/20 animate-in fade-in slide-in-from-bottom-4 duration-300">
        
        {/* ❌ CLOSE BUTTON */}
        <button 
            onClick={() => setIsSyncBarDismissed(true)} 
            className="absolute -top-2 -right-2 bg-slate-800 hover:bg-red-500 text-white rounded-full p-1.5 border border-white/10 shadow-lg transition-all hover:scale-110"
        >
            <X className="h-3 w-3" />
        </button>

        <div className="flex flex-col">
            <span className="text-[10px] font-black text-indigo-400 uppercase tracking-widest">Production Pipeline</span>
            <span className="text-sm font-bold">{productionAllocations.length} SKUs Identified</span>
        </div>

        <Button onClick={() => setIsSyncDialogOpen(true)} className="bg-indigo-600 hover:bg-indigo-500 rounded-xl px-6 h-12 font-black uppercase text-[10px] tracking-widest">
            Sync to Mfg Plan <Send className="ml-2 h-4 w-4" />
        </Button>
    </div>
)}

                {/* 📋 SYNC DIALOG OVERLAY */}
               <Dialog open={isSyncDialogOpen} onOpenChange={setIsSyncDialogOpen}>
    <DialogContent className="max-w-md rounded-[2rem] border-none shadow-2xl">
        <DialogHeader>
            <DialogTitle className="uppercase italic font-black text-slate-800 tracking-tight">
                Finalize Manufacturing Sync
            </DialogTitle>
        </DialogHeader>

        <div className="space-y-6 py-4">
            {/* 📍 MAPPING SUMMARY LIST */}
            <div className="bg-slate-50 rounded-2xl border border-slate-100 p-4">
                <p className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] mb-3">
                    Items for Production
                </p>
                <div className="space-y-2 max-h-48 overflow-y-auto pr-2 scrollbar-thin">
                    {/* Inside your Dialog mapping */}
{productionAllocations.map((item, idx) => (
    <div key={idx} className={`flex justify-between items-center bg-white p-3 rounded-xl border shadow-sm group hover:border-indigo-300 transition-all ${item.is_sub_component ? 'border-l-4 border-l-amber-400' : ''}`}>
        <div className="flex flex-col">
            <div className="flex items-center gap-2">
                <span className="text-xs font-black text-slate-700">{item.sku_name}</span>
                {item.is_sub_component && (
                    <Badge className="bg-amber-100 text-amber-700 text-[8px] font-black uppercase px-1 h-3.5">
                        Raw Material
                    </Badge>
                )}
            </div>
            <div className="flex items-center gap-2">
                <span className="text-[9px] font-bold text-indigo-500 uppercase">
                    Ticket #{item.ticket_id}
                </span>
                {item.is_sub_component && (
                    <>
                        <div className="h-1 w-1 rounded-full bg-slate-200" />
                        <span className="text-[9px] font-medium text-slate-400">
                            For: {item.parent_sku_name}
                        </span>
                    </>
                )}
            </div>
        </div>
        <div className="text-right flex flex-col items-end">
            <span className="text-sm font-black text-slate-900 leading-none">{item.qty}</span>
            <span className="text-[8px] font-bold text-slate-400 uppercase tracking-tighter">Units</span>
        </div>
    </div>
))}
                </div>
            </div>

            {/* 🏗️ PLAN SELECTION */}
            <div className="space-y-4">
                <div className="space-y-1.5">
                    <Label className="text-[10px] font-black uppercase text-slate-400 tracking-widest ml-1">
                        Select Destination Plan
                    </Label>
                    <select 
                        className="w-full h-12 rounded-xl border border-slate-200 bg-white px-4 font-bold text-sm focus:ring-2 focus:ring-indigo-500 outline-none transition-all"
                        value={selectedPlanId} 
                        onChange={(e) => setSelectedPlanId(e.target.value)}
                    >
                        <option value="">+ Create New Plan Instead</option>
                        {openPlans.map((p: any) => (
                            <option key={p.id} value={p.id}>
                                ID: {p.id} | {p.plan_name || p.name}
                            </option>
                        ))}
                    </select>
                </div>

                {!selectedPlanId && (
                    <div className="space-y-1.5 animate-in fade-in slide-in-from-top-2 duration-300">
                        <Label className="text-[10px] font-black uppercase text-slate-400 tracking-widest ml-1">
                            New Plan Description
                        </Label>
                        <Input 
                            placeholder="e.g. Urgent Batch - April 2026" 
                            value={newPlanName} 
                            onChange={(e) => setNewPlanName(e.target.value)} 
                            className="h-12 rounded-xl border-slate-200 font-bold focus:ring-indigo-500" 
                        />
                    </div>
                )}
            </div>
        </div>

        <DialogFooter className="gap-2 sm:gap-0">
            <Button 
                variant="ghost" 
                onClick={() => setIsSyncDialogOpen(false)}
                className="font-black uppercase text-[10px] tracking-widest text-slate-400 hover:text-slate-600"
            >
                Cancel
            </Button>
            <Button 
                onClick={handleBatchSync} 
                disabled={isSubmitting} 
                className="bg-slate-900 hover:bg-indigo-600 text-white rounded-xl px-10 h-12 font-black uppercase text-[10px] tracking-widest shadow-xl transition-all active:scale-95"
            >
                {isSubmitting ? (
                    <Loader2 className="animate-spin h-4 w-4" />
                ) : (
                    "Finalize & Sync"
                )}
            </Button>
        </DialogFooter>
    </DialogContent>
</Dialog>



                <DialogFooter className="p-4 border-t dark:border-gray-700 bg-gray-50 dark:bg-gray-900">
                    <Button onClick={handleSubmit} disabled={isSubmitting} className="bg-purple-600 hover:bg-purple-700 text-white w-full sm:w-auto">
                        {isSubmitting ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Saving Allocations...</> : 'Submit All Allocations'}
                    </Button>
                    <Button variant="outline" onClick={onClose} disabled={isSubmitting}>Cancel</Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
};