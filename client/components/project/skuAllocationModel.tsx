"use client"

import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Package, X } from "lucide-react";
import { useEffect, useState } from "react";
import { TicketServices } from "@/middleware/services/project-house/ticketServices";
import { toast } from "sonner";

// The interfaces defined in the main file are needed here.
// Re-import or ensure access to: TicketAndSubTickets, User, Product, SkuQty, AllocationSku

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
    // State to hold and manage the editable quantities
    const [allocations, setAllocations] = useState<Map<number, Map<number, number>>>(new Map()); // Map<sku_id, Map<sub_ticket_id, qty>>
    const [isSubmitting, setIsSubmitting] = useState(false);

    // Initialize state when data changes (when modal is opened)
    useEffect(() => {
        const newAllocations = new Map<number, Map<number, number>>();
        data.forEach(sku => {
            const subMap = new Map<number, number>();
            sku.sub_ticket_allocations.forEach((qty, subTId) => {
                subMap.set(subTId, qty);
                subMap.set(subTId, qty);
            });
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
                // Assuming TicketServices.updateTicketSkus handles setting/updating SKUs
                // If quantity is 0, it may need special handling (e.g., removal),
                // but here we only submit > 0 quantities.
                return TicketServices.updateTicketSkus(subTId, skus);
            });

            await Promise.all(updatePromises);
            
            toast.success("✅ SKU allocations updated successfully.");
            onClose();
            if (onRefresh) onRefresh();

        } catch (error) {
            console.error("❌ Error during SKU Allocation Submission:", error);
            alert("Failed to update allocations. See console for details.");
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <Dialog open={open} onOpenChange={onClose}>
            <DialogContent className="max-w-7xl h-[90vh] flex flex-col p-0">
                <DialogHeader className="p-4 border-b dark:border-gray-700">
                    <DialogTitle className="text-xl font-bold flex items-center">
                        <Package className="mr-2 h-6 w-6 text-purple-500" /> 
                        Manage SKU Allocation for "{mainTicket.project_name}"
                    </DialogTitle>
                    <p className="text-sm text-gray-500 dark:text-gray-400">
                        Allocate the required quantities from the parent project to the respective sub-tickets.
                    </p>
                </DialogHeader>

                <div className="flex-grow overflow-y-auto">
                    <Table className="w-full">
                        <TableHeader>
                            <TableRow className="bg-gray-100 dark:bg-gray-800 sticky top-0 z-10">
                                {/* Fixed Columns */}
                                <TableHead className="w-[200px] sticky left-0 z-20 bg-gray-100 dark:bg-gray-800">SKU / Image</TableHead>
                                <TableHead className="text-center">Inventory Stock</TableHead>
                                <TableHead className="text-center bg-blue-50 dark:bg-blue-950/50 border-l border-r border-blue-200 dark:border-blue-800">
                                    <span className="font-bold text-blue-700 dark:text-blue-300">Parent Required Qty</span>
                                </TableHead>
                                <TableHead className="text-center">Total Allocated</TableHead>

                                {/* Dynamic Sub-Ticket Columns */}
                                {subTickets.map(subT => (
                                    <TableHead key={subT.project_id} className="text-center border-l border-r">
                                        <div className="flex flex-col text-sm font-semibold">
                                            <span>Sub-Ticket #{subT.project_id}</span>
                                            <span className="text-xs font-normal text-gray-500">{subT.project_name}</span>
                                            <span className="text-xs font-normal text-green-600 dark:text-green-400">Owner: {getUserName(subT.owner_id, allUsers)}</span>
                                        </div>
                                    </TableHead>
                                ))}
                            </TableRow>
                        </TableHeader>

                        <TableBody>
                            {data.map(sku => {
                                const totalAllocated = calculateTotalAllocated(sku.sku_id);
                                const isOverAllocated = totalAllocated > sku.parent_qty;
                                const imageUrl = getSkuImage(sku.sku_id);

                                return (
                                    <TableRow key={sku.sku_id} className={isOverAllocated ? 'bg-red-50/50 dark:bg-red-950/50' : ''}>
                                        
                                        {/* SKU Name & Image */}
                                        <TableCell className="sticky left-0 bg-white dark:bg-gray-900 border-r min-w-[200px]">
                                            <div className="flex items-center space-x-2">
                                                {imageUrl ? (
                                                    <img src={imageUrl} alt={sku.sku_name} className="w-8 h-8 rounded object-cover" />
                                                ) : (
                                                    <div className="w-8 h-8 rounded bg-gray-200 dark:bg-gray-700 flex items-center justify-center text-gray-500 text-xs">
                                                        <Package size={16} />
                                                    </div>
                                                )}
                                                <span className="font-medium text-sm">{sku.sku_name}</span>
                                            </div>
                                        </TableCell>

                                        {/* Inventory */}
                                        <TableCell className="text-center text-green-600 font-bold">
                                            {sku.inventory}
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
                        </TableBody>
                    </Table>
                </div>

                <DialogFooter className="p-4 border-t dark:border-gray-700 bg-gray-50 dark:bg-gray-900">
                    <Button 
                        onClick={handleSubmit} 
                        disabled={isSubmitting}
                        className="bg-purple-600 hover:bg-purple-700 text-white w-full sm:w-auto"
                    >
                        {isSubmitting ? 'Saving Allocations...' : 'Submit All Allocations'}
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