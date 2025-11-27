"use client";

import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Package, X, Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { TicketServices } from "@/middleware/services/project-house/ticketServices";
import { toast } from "sonner";
import { useGlobalCapacity } from "../ui/GlobalSkusCapacity"; // 👈 IMPORT THE HOOK

import { Tooltip, TooltipTrigger, TooltipContent, TooltipProvider } from "@/components/ui/tooltip";
import { TooltipPortal } from "@radix-ui/react-tooltip";

// Interface definitions (assuming they are globally available or imported)
interface AllocationSku {
    sku_id: number;
    sku_name: string;
    parent_qty: number;
    inventory: number; // This is the old inventory, now potentially overridden by global capacity
    sub_ticket_allocations: Map<number, number>; // Original map for sub-ticket allocations
    commitments_detail: any[] | null;
}
interface TicketAndSubTickets {
    project_id: number;
    project_name: string;
    assigned_department: string;
    owner_id: number | null;
    // ... other properties
}
interface Product {
    id: number;
    image_url: string | null;
    // ... other properties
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

    // State to hold and manage the editable quantities
    // Map<sku_id, Map<sub_ticket_id, qty>>
    const [allocations, setAllocations] = useState<Map<number, Map<number, number>>>(new Map()); 
    const [isSubmitting, setIsSubmitting] = useState(false);

    // Initialize state when data changes (when modal is opened/data refreshed)
    useEffect(() => {
        const newAllocations = new Map<number, Map<number, number>>();
        data.forEach(sku => {
            const subMap = new Map<number, number>();
            
            // Iterate over the sub_ticket_allocations map from the sku data
            if (sku.sub_ticket_allocations instanceof Map) {
                 sku.sub_ticket_allocations.forEach((qty, subTId) => {
                    subMap.set(subTId, qty);
                 });
            } else if (Array.isArray(sku.sub_ticket_allocations)) {
                // Handle potential array data structure if Map initialization was not clean
                // Assuming it's an array of [sub_ticket_id, qty] tuples if it's not a true Map
                (sku.sub_ticket_allocations as [number, number][]).forEach(([subTId, qty]) => {
                    subMap.set(subTId, qty);
                });
            }
            
            newAllocations.set(sku.sku_id, subMap);
        });
        setAllocations(newAllocations);
    }, [data]);

    const handleQtyChange = (skuId: number, subTId: number, value: string) => {
        const qty = parseInt(value) || 0;

        setAllocations(prevAllocations => {
            const newAllocations = new Map(prevAllocations);
            const subMap = new Map(newAllocations.get(skuId) || new Map());
            
            subMap.set(subTId, qty);
            newAllocations.set(skuId, subMap);
            return newAllocations;
        });
    };

    const calculateTotalAllocated = (skuId: number) => {
        let total = 0;
        allocations.get(skuId)?.forEach(qty => {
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
            // 1. Prepare data structure: Map<sub_ticket_id, SkuQty[]>
            const updatesBySubTicket = new Map<number, SkuQty[]>();

            allocations.forEach((subTicketMap, skuId) => {
                subTicketMap.forEach((qty, subTId) => {
                    // Only include SKUs with a quantity greater than 0
                    if (qty > 0) { 
                        if (!updatesBySubTicket.has(subTId)) {
                            updatesBySubTicket.set(subTId, []);
                        }
                        updatesBySubTicket.get(subTId)?.push({ sku_id: skuId, qty: qty });
                    }
                });
            });

            // 2. Call the update service for each sub-ticket
            const updatePromises = Array.from(updatesBySubTicket.entries()).map(([subTId, skus]) => {
                return TicketServices.updateTicketSkus(subTId, skus);
            });

            await Promise.all(updatePromises);
            
            toast.success("✅ SKU allocations updated successfully.");
            onClose();
            if (onRefresh) onRefresh();

        } catch (error) {
            console.error("❌ Error during SKU Allocation Submission:", error);
            // Show toast for error
            toast.error("❌ Failed to update allocations. See console for details.");
        } finally {
            setIsSubmitting(false);
        }
    };
    
    // Show a loading state if global capacity is still being fetched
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
    
    // Optionally handle error state
    if (globalError) {
        return (
            <Dialog open={open} onOpenChange={onClose}>
                <DialogContent className="max-w-md p-6">
                    <DialogHeader>
                        <DialogTitle className="text-red-600">Capacity Load Error</DialogTitle>
                    </DialogHeader>
                    <p className="text-gray-700">Could not load global SKU capacity data: {globalError}</p>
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
                        Allocate the required quantities from the parent project to the respective sub-tickets. <span className="font-semibold text-purple-500">Global Stock/Commitment data is displayed for context.</span>
                    </p>
                </DialogHeader>

                <div className="flex-grow overflow-y-auto">
                    <Table className="w-full">
                        <TableHeader>
    <TableRow className="bg-gray-100 dark:bg-gray-800 sticky top-0 z-10">
        {/* Fixed Columns */}
        <TableHead className="w-[200px] sticky left-0 z-20 bg-gray-100 dark:bg-gray-800">SKU / Image</TableHead>
        <TableHead className="text-center">Global Inventory Stock</TableHead>
        <TableHead className="text-center bg-blue-50 dark:bg-blue-950/50 border-l border-r border-blue-200 dark:border-blue-800">
            <span className="font-bold text-blue-700 dark:text-blue-300">Parent Required Qty</span>
        </TableHead>
        <TableHead className="text-center">Total Allocated</TableHead>

        {/* NEW GLOBAL COMMITMENT COLUMNS - Using data from the hook's lookup */}
        <TableHead className="text-center bg-yellow-50 dark:bg-yellow-950/50 border-l border-r border-yellow-200 dark:border-yellow-800 min-w-[120px]">
            <span className="font-bold text-yellow-700 dark:text-yellow-300">WH-Inventory</span>
            <div className="text-xs font-normal text-gray-500">(Comp / Req)</div>
        </TableHead>
        <TableHead className="text-center bg-red-50 dark:bg-red-950/50 border-l border-r border-red-200 dark:border-red-800 min-w-[120px]">
            <span className="font-bold text-red-700 dark:text-red-300">Production</span>
            <div className="text-xs font-normal text-gray-500">(Comp / Req)</div>
        </TableHead>
        <TableHead className="text-center bg-green-50 dark:bg-green-950/50 border-l border-r border-green-200 dark:border-green-800 min-w-[120px]">
            <span className="font-bold text-green-700 dark:text-green-300">Procurement</span>
            <div className="text-xs font-normal text-gray-500">(Comp / Req)</div>
        </TableHead>
        {/* END NEW GLOBAL COMMITMENT COLUMNS */}

        {/* Dynamic Sub-Ticket Columns */}
        {subTickets.map(subT => (
            <TableHead key={subT.project_id} className="text-center border-l border-r min-w-[150px]">
                <div className="flex flex-col text-sm font-semibold">
                    <span>Sub-Ticket #{subT.project_id}</span>
                    <span className="text-xs font-normal text-gray-500">{subT.project_name}</span>
                    <span className="text-xs font-normal text-gray-500">Dept:{subT.assigned_department}</span>
                    <span className="text-xs font-normal text-green-600 dark:text-green-400">Owner: {getUserName(subT.owner_id, allUsers)}</span>
                </div>
            </TableHead>
        ))}
    </TableRow>
</TableHeader>

                        <TableBody>
                            <TooltipProvider>
    {data.map(sku => {
        const totalAllocated = calculateTotalAllocated(sku.sku_id);
        const isOverAllocated = totalAllocated > sku.parent_qty;
        const imageUrl = getSkuImage(sku.sku_id);
        const hasImage = !!imageUrl;
        
        // 👇 GET GLOBAL CAPACITY DATA
        const globalSku = getSkuCapacity(sku.sku_id); 
        
        // 👇 CALCULATE DEPARTMENT COMMITMENTS from the GLOBAL data
        // We use the global commitments array if available, otherwise fallback to the current ticket's commitments
        const deptCommitments = calculateDeptCommitments(globalSku?.commitments_detail || sku.commitments_detail || []); 
        
        const inventoryStock = globalSku?.available_stock !== undefined ? globalSku.available_stock : sku.inventory;


        return (
            <TableRow key={sku.sku_id} className={isOverAllocated ? 'bg-red-50/50 dark:bg-red-950/50' : ''}>
                
                {/* SKU Name & Image */}
                <TableCell className="sticky left-0 bg-white dark:bg-gray-900 border-r min-w-[200px]">
                                                <div className="flex items-center space-x-2">
                                                    
                                                    {/* Tooltip implementation starts here */}
                                                    {hasImage ? (
                                                        <Tooltip>
                                                            <TooltipTrigger asChild>
                                                                {/* Wrapper for the small image */}
                                                                <div className="relative"> 
                                                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                                                    <img
                                                                        src={imageUrl}
                                                                        alt={sku.sku_name}
                                                                        className="w-8 h-8 rounded object-cover cursor-zoom-in"
                                                                    />
                                                                </div>
                                                            </TooltipTrigger>
                                                            <TooltipPortal>
                                                                <TooltipContent 
                                                                    side="right" 
                                                                    className="p-1 max-w-lg bg-white dark:bg-gray-800 border dark:border-gray-700 rounded-md shadow-xl"
                                                                >
                                                                    {/* Full-size image inside the tooltip */}
                                                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                                                    <img
                                                                        src={imageUrl}
                                                                        alt={sku.sku_name}
                                                                        className="w-[350px] h-auto rounded object-contain"
                                                                    />
                                                                </TooltipContent>
                                                            </TooltipPortal>
                                                        </Tooltip>
                                                    ) : (
                                                        // Fallback when no image URL exists
                                                        <div className="w-8 h-8 rounded bg-gray-200 dark:bg-gray-700 flex items-center justify-center text-gray-500 text-xs">
                                                            <Package size={16} />
                                                        </div>
                                                    )}
                                                    
                                                    <span className="font-medium text-sm">{sku.sku_name}</span>
                                                </div>
                                            </TableCell>

                {/* Inventory (Global) */}
                <TableCell className="text-center text-green-600 font-bold">
                    {inventoryStock} {/* 👈 USING GLOBAL STOCK */}
                </TableCell>

                {/* Parent Required */}
                <TableCell className="text-center bg-blue-50 dark:bg-blue-950/50 font-bold text-blue-700 dark:text-blue-300 border-l border-r">
                    {sku.parent_qty}
                </TableCell>

                {/* Total Allocated */}
                <TableCell className={`text-center font-bold ${isOverAllocated ? 'text-red-600' : 'text-purple-600'}`}>
                    {totalAllocated}
                    {isOverAllocated && <X size={14} className="inline ml-1 text-red-600" title="Over-Allocated"/>}
                </TableCell>
                
                {/* 👇 NEW GLOBAL DEPARTMENT COMMITMENT CELLS 👇 */}
                <TableCell className="text-center bg-yellow-50 dark:bg-yellow-950/50 border-l border-r font-medium text-sm">
                    {/* wh-inventory is at index 0 in DEPARTMENT_COLUMNS */}
                    {deptCommitments['wh-inventory'].completed} / {deptCommitments['wh-inventory'].requested}
                </TableCell>
                <TableCell className="text-center bg-red-50 dark:bg-red-950/50 border-l border-r font-medium text-sm">
                    {/* production is at index 1 */}
                    {deptCommitments['production'].completed} / {deptCommitments['production'].requested}
                </TableCell>
                <TableCell className="text-center bg-green-50 dark:bg-green-950/50 border-l border-r font-medium text-sm">
                    {/* procurement is at index 2 */}
                    {deptCommitments['procurement'].completed} / {deptCommitments['procurement'].requested}
                </TableCell>
                {/* 👆 END NEW GLOBAL CELLS 👆 */}


                {/* Sub-Ticket Allocation Fields */}
                {subTickets.map(subT => (
                    <TableCell key={subT.project_id} className="text-center border-l border-r">
                        <Input
                            type="number"
                            min="0"
                            value={allocations.get(sku.sku_id)?.get(subT.project_id) || ''}
                            onChange={(e) => handleQtyChange(sku.sku_id, subT.project_id, e.target.value)}
                            className="w-20 text-center text-sm mx-auto"
                            placeholder="0"
                        />
                    </TableCell>
                ))}
            </TableRow>
        );
    })}
    </TooltipProvider>
</TableBody>
                    </Table>
                </div>

                <DialogFooter className="p-4 border-t dark:border-gray-700 bg-gray-50 dark:bg-gray-900">
                    <Button 
                        onClick={handleSubmit} 
                        disabled={isSubmitting}
                        className="bg-purple-600 hover:bg-purple-700 text-white w-full sm:w-auto"
                    >
                        {isSubmitting ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Saving Allocations...</> : 'Submit All Allocations'}
                    </Button>
                    <Button 
                        variant="outline" 
                        onClick={onClose}
                        disabled={isSubmitting}
                    >
                        Cancel
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
};