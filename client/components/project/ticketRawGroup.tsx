"use client";

import React, { useEffect, useState, useMemo } from "react";
import useSearchStore from "@/stores/searchStore";
import Link from "next/link";
import { TicketBifurcation } from "@/middleware/models/project-house/ticketBifurcation";
import { User } from "@/middleware/models/User";
import { Pencil, Eye, ChevronDown, ChevronRight, Loader2, Plus } from "lucide-react";
import { Dialog, DialogContent, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import SkuQtyEditor from "./SkuQtyEditor"; // Assuming this path
import { Product, ProductsService } from "@/middleware"; // Assuming this path
import { TicketServices } from "@/middleware/services/project-house/ticketServices"; // Assuming this path


// --- Interfaces (Keep them consistent) ---
interface SkuQty {
    sku_id: number;
    qty: number;
    uom?: string;
}

interface TicketRowGroupProps {
    // 🌟 Tickets to display at this level
    tickets: TicketBifurcation[];
    allUsers: User[];
    allSkus: Product[]; // Pass SKUs down
    onRefresh: () => void;
    // 🌟 For recursion and indentation
    level: number;
}


// --- Helper Functions (Move or keep local) ---

const formatDate = (dateString: string | null | undefined): string => {
    if (!dateString) return "N/A";
    try {
        return new Date(dateString).toLocaleDateString("en-GB");
    } catch {
        return dateString;
    }
};

const ownerLookup = (id: number, allUsers: User[]) => {
    const user = allUsers.find((u) => u.id === id);
    return user?.name || user?.email || `User#${id}`;
};

// =============================================
// 🌟 RECURSIVE COMPONENT
// =============================================

export default function TicketRowGroup({ 
    tickets, 
    allUsers, 
    allSkus, 
    onRefresh, 
    level = 0 
}: TicketRowGroupProps) {

    // 🌟 STATE FOR RECURSION: Tracks which ticket IDs are currently expanded
    const [expandedTickets, setExpandedTickets] = useState<number[]>([]);
    const [subTicketsData, setSubTicketsData] = useState<{ [key: number]: TicketBifurcation[] }>({});
    const [loadingTicketId, setLoadingTicketId] = useState<number | null>(null);

    // --- State for Modals (Keep local if necessary) ---
    const [skuDialogOpen, setSkuDialogOpen] = useState(false);
    const [editingSkus, setEditingSkus] = useState<SkuQty[]>([]);
    const [selectedTicketId, setSelectedTicketId] = useState<number | null>(null);
    const [skuViewDialogOpen, setSkuViewDialogOpen] = useState(false);
    const [viewSkus, setViewSkus] = useState<SkuQty[]>([]);
    const [viewTicketId, setViewTicketId] = useState<number | null>(null);

    const skuLookup = (id: number) => {
        const sku = allSkus.find((s) => s.id === id);
        return sku ? `${sku.sku} (${sku.unit_of_measure})` : `SKU#${id}`;
    };

    const searchTerm = useSearchStore((state) => state.searchTerm);

    const filteredTickets = useMemo(() => {
        const normalizedSearch = searchTerm.toLowerCase();
        if (level > 0 || !normalizedSearch) return tickets; // Only filter at the root level if you want to avoid re-filtering nested data
        
        return tickets.filter((ticket) => {
            // ... (Your existing filtering logic)
            const requester = ownerLookup(ticket.requester_id, allUsers).toLowerCase();
            const owner = ownerLookup(ticket.owner_id, allUsers).toLowerCase();
            return (
                ticket.project_name?.toLowerCase().includes(normalizedSearch) ||
                ticket.project_id.toString().includes(normalizedSearch) ||
                requester.includes(normalizedSearch) ||
                owner.includes(normalizedSearch)
            );
        });
    }, [tickets, allUsers, searchTerm, level]);


    // =============================================
    // 🌟 RECURSIVE LOGIC HANDLERS
    // =============================================

    const toggleTicketExpansion = async (ticketId: number) => {
        const isExpanded = expandedTickets.includes(ticketId);

        if (isExpanded) {
            // Collapse: Remove ID from expanded list
            setExpandedTickets(expandedTickets.filter(id => id !== ticketId));
        } else {
            // Expand: Add ID to expanded list
            setExpandedTickets([...expandedTickets, ticketId]);
            
            // Check if sub-tickets have already been fetched
            if (!subTicketsData[ticketId]) {
                setLoadingTicketId(ticketId);
                try {
                    // 🌟 API CALL TO FETCH NEXT LEVEL
                    const subTickets = await TicketServices.getSubTickets(ticketId); 
                    
                    // The service call should hit your new /tickets/<parent_id>/sub-tickets endpoint
                    setSubTicketsData(prev => ({ ...prev, [ticketId]: subTickets }));
                } catch (error) {
                    console.error(`❌ Error fetching sub-tickets for ${ticketId}`, error);
                    setSubTicketsData(prev => ({ ...prev, [ticketId]: [] })); // Set empty array on error
                } finally {
                    setLoadingTicketId(null);
                }
            }
        }
    };
    
    // =============================================
    // SKU HANDLERS (Same as original, slightly cleaned up)
    // =============================================

    const handleEditSkus = (ticket: TicketBifurcation) => {
        setSelectedTicketId(ticket.project_id);
        // Correctly handle the skus structure (skus is an array of SkuQty)
        setEditingSkus(Array.isArray(ticket.skus) ? ticket.skus : []);
        setSkuDialogOpen(true);
    };

    const handleSaveSkus = async (values: SkuQty[]) => {
        if (!selectedTicketId) return;
        try {
            await TicketServices.updateTicketSkus(selectedTicketId, values);
            // Refresh the whole structure to update the inventory counts everywhere
            await onRefresh(); 
            setSkuDialogOpen(false);
        } catch (error) {
            console.error("❌ Error updating SKUs", error);
            // Handle error display here (e.g., using a toast/notification)
        }
    };
    
    // --- Render Logic ---

    // The component is designed to render the <tbody> content, 
    // to be used inside the main table structure.

    return (
        <>
            {filteredTickets.length > 0 ? (
                filteredTickets.map((ticket) => {
                    const isExpanded = expandedTickets.includes(ticket.project_id);
                    const subTickets = subTicketsData[ticket.project_id] || [];
                    const isLoading = loadingTicketId === ticket.project_id;
                    const indentationStyle = { paddingLeft: `${16 + level * 20}px` };

                    return (
                        <React.Fragment key={ticket.project_id}>
                            {/* --- 1. Current Ticket Row --- */}
                            <tr 
                                className={`hover:bg-gray-700/50 transition-colors duration-150 ${level > 0 ? 'bg-gray-800' : ''}`}
                            >
                                <td className="px-4 py-4 text-center flex items-center" style={indentationStyle}>
                                    
                                    {/* 🌟 EXPANSION TOGGLE / EYE ICON */}
                                    {ticket.has_sub_tickets ? (
                                        <button 
                                            onClick={() => toggleTicketExpansion(ticket.project_id)}
                                            className="text-gray-400 hover:text-blue-400 mr-2"
                                            disabled={isLoading}
                                            aria-label={isExpanded ? "Collapse" : "Expand"}
                                        >
                                            {isLoading ? (
                                                <Loader2 size={18} className="animate-spin" />
                                            ) : isExpanded ? (
                                                <ChevronDown size={18} />
                                            ) : (
                                                <ChevronRight size={18} />
                                            )}
                                        </button>
                                    ) : (
                                        // Placeholder for alignment if no sub-tickets
                                        <div style={{ width: '18px', height: '18px' }} className="mr-2"></div> 
                                    )}

                                    {/* ✏️ Direct Link to Sub-Project View (Optional) */}
                                    <Link 
                                        href={`/project-house/sub_project/${ticket.project_id}`} 
                                        className="text-gray-400 hover:text-red-400"
                                    >
                                        <Eye size={18} />
                                    </Link>
                                </td>

                                {/* --- Other columns remain the same --- */}
                                <td className="px-4 py-4 text-blue-400">#{ticket.project_id}</td>
                                <td className="px-4 py-4 text-red-500">{ticket.project_name || "N/A"}</td>
                                <td className="px-4 py-4">{ownerLookup(ticket.requester_id, allUsers)}</td>
                                <td className="px-4 py-4">{ownerLookup(ticket.owner_id, allUsers)}</td>
                                <td className="px-4 py-4 text-gray-400">{formatDate(ticket.created_at)}</td>
                                <td className="px-4 py-4">
                                    <span className={`px-2 inline-flex text-xs leading-5 font-semibold rounded-full ${
                                        ticket.state === "approved" ? "bg-green-600/20 text-green-400" :
                                        ticket.state === "raised" ? "bg-yellow-600/20 text-yellow-400" :
                                        "bg-gray-600/20 text-gray-400"
                                    }`}>
                                        {ticket.status || ticket.state}
                                    </span>
                                </td>
                                <td className="px-4 py-4">{formatDate(ticket.deadline_date)}</td>

                                {/* SKU/Qty column (Same logic as original) */}
                                <td className="px-4 py-4 text-sm">
                                    <div className="flex flex-col space-y-1">
                                        {ticket.skus.slice(0, 3).map((s, i) => (
                                            <div key={i} className="flex justify-between">
                                                <span>{skuLookup(s.sku_id)}</span>
                                                <span>{s.qty}</span>
                                            </div>
                                        ))}

                                        {/* 👁 View more SKUs (if >3) */}
                                        {ticket.skus.length > 3 && (
                                            <Button
                                                size="xs"
                                                variant="ghost"
                                                className="text-blue-400 mt-1"
                                                onClick={() => {
                                                    setViewSkus(ticket.skus);
                                                    setViewTicketId(ticket.project_id);
                                                    setSkuViewDialogOpen(true);
                                                }}
                                            >
                                                +{ticket.skus.length - 3} more
                                            </Button>
                                        )}

                                        {/* ✏️ Edit SKUs (always visible) */}
                                        <button
                                            onClick={() => handleEditSkus(ticket)}
                                            className="flex items-center text-yellow-400 hover:text-yellow-300 mt-1 text-xs"
                                        >
                                            <Pencil size={14} className="mr-1" /> Edit SKUs
                                        </button>
                                    </div>
                                </td>

                                <td className="px-4 py-4 truncate">{ticket.remarks || "—"}</td>
                            </tr>
                            
                            {/* --- 2. Sub-Tickets Row (Recursive Call) --- */}
                            {isExpanded && subTickets.length > 0 && (
                                <TicketRowGroup
                                    tickets={subTickets}
                                    allUsers={allUsers}
                                    allSkus={allSkus}
                                    onRefresh={onRefresh}
                                    level={level + 1} // 🌟 Increase the level for indentation
                                />
                            )}
                            {/* --- 3. No Sub-Tickets Message --- */}
                            {isExpanded && subTickets.length === 0 && !isLoading && (
                                <tr className="bg-gray-800/50">
                                    <td colSpan={10} className="text-center italic text-gray-400 py-2">
                                        No sub-tickets available.
                                    </td>
                                </tr>
                            )}
                        </React.Fragment>
                    );
                })
            ) : (
                // Only show this message for the root level if no tickets were passed
                level === 0 && (
                    <tr>
                        <td colSpan={10} className="px-4 py-4 text-center text-gray-400 italic">
                            No tickets match your search.
                        </td>
                    </tr>
                )
            )}
            
            {/* --- Modals (Defined once at the root level of the table structure) --- */}
            {level === 0 && (
                <>
                    {/* ✳️ View All SKUs Modal (Same as original) */}
                    <Dialog open={skuViewDialogOpen} onOpenChange={setSkuViewDialogOpen}>
                        <DialogContent className="bg-gray-900 border border-gray-700 text-white">
                            <DialogTitle>All SKUs for Ticket #{viewTicketId} / Total SKU:#{viewSkus.length}</DialogTitle>
                            <div className="max-h-80 overflow-y-auto mt-3 space-y-2 pr-2">
                                {viewSkus.map((s, i) => (
                                    <div key={i} className="flex justify-between border-b border-gray-700 pb-1">
                                        <span>{skuLookup(s.sku_id)}</span>
                                        <span>{s.qty}</span>
                                    </div>
                                ))}
                            </div>
                            <DialogFooter>
                                <Button variant="secondary" onClick={() => setSkuViewDialogOpen(false)}>
                                    Close
                                </Button>
                            </DialogFooter>
                        </DialogContent>
                    </Dialog>
                
                    {/* Existing SKU editor (Same as original) */}
                    <SkuQtyEditor
                        open={skuDialogOpen}
                        onClose={() => setSkuDialogOpen(false)}
                        allSkus={allSkus}
                        initialValues={editingSkus}
                        onSave={handleSaveSkus}
                    />
                </>
            )}
        </>
    );
}

// -------------------------------------------------------------

// =============================================
// 2. The Main Root Component (`TicketPreview`)
// =============================================

// This component now handles the main data fetching and renders the table wrapper and the recursive component.
export default function TicketPreview({ tickets: rootTickets, allUsers, onRefresh }: TicketPreviewProps) {
    const [allSkus, setAllSkus] = useState<Product[]>([]);
    
    // Fetch all SKUs once at the top level
    useEffect(() => {
        const loadSkus = async () => {
            try {
                const [skus] = await Promise.all([ProductsService.getAllProducts()]);
                setAllSkus(skus);
            } catch (error) {
                console.error("Error loading SKUs", error);
            }
        };
        loadSkus();
    }, []);

    const searchTerm = useSearchStore((state) => state.searchTerm);
    
    // Only filter the root tickets here. Recursion handles filtering for nested tickets.
    const filteredRootTickets = useMemo(() => {
        const normalizedSearch = searchTerm.toLowerCase();
        return rootTickets.filter((ticket) => {
            if (!normalizedSearch) return true;
            // ... (Your existing filtering logic)
            const requester = ownerLookup(ticket.requester_id, allUsers).toLowerCase();
            const owner = ownerLookup(ticket.owner_id, allUsers).toLowerCase();
            return (
                ticket.project_name?.toLowerCase().includes(normalizedSearch) ||
                ticket.project_id.toString().includes(normalizedSearch) ||
                requester.includes(normalizedSearch) ||
                owner.includes(normalizedSearch)
            );
        });
    }, [rootTickets, allUsers, searchTerm]);
    
    // --- Render ---

    return (
        <div className="p-4 bg-gray-900 text-white rounded-lg shadow-xl overflow-x-auto">
            <div className="flex justify-between items-center mb-6">
                {/* Link to Add New Ticket */}
                <Link href="/project-house/add-ticket">
                    <button className="flex items-center space-x-2 bg-blue-600 text-white font-semibold px-4 py-2 rounded-md shadow-md hover:bg-blue-700 transition-colors duration-200 transform hover:scale-[1.01]">
                         <Plus size={20} />
                         <span>Add New Ticket</span>
                    </button>
                </Link>
                <h2 className="text-2xl font-bold">Ticket Preview</h2>
            </div>

            <div className="border-t border-gray-700 pt-6">
                <table className="min-w-full divide-y divide-gray-700">
                    <thead className="bg-gray-800">
                        <tr>
                            <th className="px-4 py-3 text-left text-xs font-medium uppercase">Actions</th>
                            <th className="px-4 py-3 text-left text-xs font-medium uppercase">ID</th>
                            <th className="px-4 py-3 text-left text-xs font-medium uppercase">Project Name</th>
                            <th className="px-4 py-3 text-left text-xs font-medium uppercase">Requester</th>
                            <th className="px-4 py-3 text-left text-xs font-medium uppercase">Owner</th>
                            <th className="px-4 py-3 text-left text-xs font-medium uppercase">Raised On</th>
                            <th className="px-4 py-3 text-left text-xs font-medium uppercase">Status</th>
                            <th className="px-4 py-3 text-left text-xs font-medium uppercase">Deadline</th>
                            <th className="px-4 py-3 text-left text-xs font-medium uppercase">SKU/Qty</th>
                            <th className="px-4 py-3 text-left text-xs font-medium uppercase">Remarks</th>
                        </tr>
                    </thead>

                    <tbody className="divide-y divide-gray-700">
                        <TicketRowGroup
                            tickets={filteredRootTickets}
                            allUsers={allUsers}
                            allSkus={allSkus}
                            onRefresh={onRefresh}
                            level={0} // Start recursion at level 0
                        />
                    </tbody>
                </table>
            </div>

            {/* Modals are handled inside TicketRowGroup at level 0 */}
        </div>
    );
}