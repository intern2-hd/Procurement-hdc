// components/project/previewSubTicket.tsx

"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { TicketBifurcation } from "@/middleware/models/project-house/ticketBifurcation";
import { User } from "@/middleware/models/User";
import { Pencil, Eye, Plus } from "lucide-react";
import { Dialog, DialogContent, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import SkuQtyEditor from "./SkuQtyEditor"; // Assuming you have this component
import { Product, ProductsService } from "@/middleware";
import { TicketServices } from "@/middleware/services/project-house/ticketServices";
import { toast } from "sonner"; // Assuming you use sonner for notifications
import useSearchStore from "@/stores/searchStore";
import { sub } from "date-fns";

interface SkuQty {
    sku_id: number;
    qty: number;
}

interface SubTicketPreviewProps {
    parentTicket: TicketBifurcation; // Used for context/header
    subTickets: TicketBifurcation[]; // The data to display
    allUsers: User[];
    onRefresh: () => void;
    isGlobalView?: boolean; // New prop to handle the /sub-tickets (global) view
}

const formatDate = (dateString: string | null | undefined): string => {
    if (!dateString) return "N/A";
    try {
        // Ensure you match the date formatting used elsewhere
        return new Date(dateString).toLocaleDateString("en-GB"); 
    } catch {
        return dateString;
    }
};

export default function PreviewSubTicket({ 
    parentTicket, 
    subTickets, 
    allUsers, 
    onRefresh, 
    isGlobalView = false 
}: SubTicketPreviewProps) {
    
    // --- State for SKUs/Modals ---
    const [allSkus, setAllSkus] = useState<Product[]>([]);
    const [skuDialogOpen, setSkuDialogOpen] = useState(false);
    const [editingSkus, setEditingSkus] = useState<SkuQty[]>([]);
    const [selectedTicketId, setSelectedTicketId] = useState<number | null>(null);

    // State for "View All SKUs" modal
    const [skuViewDialogOpen, setSkuViewDialogOpen] = useState(false);
    const [viewSkus, setViewSkus] = useState<SkuQty[]>([]);
    const [viewTicketId, setViewTicketId] = useState<number | null>(null);



    const searchTerm = useSearchStore((state) => state.searchTerm);

  const filteredTickets = React.useMemo(() => {
    const normalizedSearch = searchTerm.toLowerCase();
    return subTickets.filter((ticket) => {
      if (!normalizedSearch) return true;
      const requester = ownerLookup(ticket.requester_id, allUsers).toLowerCase();
      const owner = ownerLookup(ticket.owner_id, allUsers).toLowerCase();
      return (
        ticket.project_name?.toLowerCase().includes(normalizedSearch) ||
        ticket.project_id.toString().includes(normalizedSearch) ||
        requester.includes(normalizedSearch) ||
        owner.includes(normalizedSearch)
      );
    });
  }, [subTickets, allUsers, searchTerm]);

    // --- Lookups ---
    const skuLookup = (id: number) => {
        const sku = allSkus.find((s) => s.id === id);
        return sku ? `${sku.sku} (${sku.unit_of_measure})` : `SKU#${id}`;
    };

    const ownerLookup = (id: number, allUsers: User[]) => {
  const user = allUsers.find((u) => u.id === id);
  
  if (user?.name) {
    return user.name;
  }
  
  if (user?.email) {
    // Split the email at the '@' symbol and return the first part (the name)
    return user.email.split('@')[0];
  }
  
  return `User#${id}`;
};
    // --- Load SKUs on mount ---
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


    // --- Handlers for SKU Editing ---

    const handleEditSkus = (ticket: TicketBifurcation) => {
        setSelectedTicketId(ticket.project_id);
        const skusArray = Array.isArray(ticket.skus)
            ? ticket.skus
            : ticket.sku_id
            ? [{ sku_id: ticket.sku_id, qty: ticket.qty || 0 }]
            : [];
        setEditingSkus(skusArray);
        setSkuDialogOpen(true);
    };

    const handleSaveSkus = async (values: SkuQty[]) => {
        if (!selectedTicketId) return;
        try {
            await TicketServices.updateTicketSkus(selectedTicketId, values);
            toast.success("SKUs updated successfully!");
            await onRefresh();
            setSkuDialogOpen(false);
        } catch (error) {
            console.error("❌ Error updating SKUs", error);
            toast.error("Failed to update SKUs. Please check permissions.");
        }
    };

    // --- Render ---

    const headerTitle = isGlobalView 
        ? "Global Sub-Ticket List" 
        : `Sub-Tickets for Parent: - ${parentTicket.project_name}`;
    
    const createLink = isGlobalView 
        ? "/project-house/add-ticket" // Link to generic new ticket for global view
        : `/project-house/add-sub-ticket/${parentTicket.project_id}`; // Link to add sub-ticket

    return (
        <div className="p-4 bg-white-900 dark:bg-gray-900 text-white border border-gray-700 dark:border-gray-800 rounded-lg shadow-xl overflow-x-auto">
            
            {/* Header and Add Button */}
            <div className="mb-6 pb-4 border-b border-gray-700 dark:border-white-700 text-gray-100 dark:text-white-200 flex justify-between items-center">
                <h2 className="text-2xl font-bold text-red-400">
                    {headerTitle}
                </h2>
                
                {/* <Link href={createLink}>
                    <button className="flex items-center space-x-2 bg-green-600 text-white font-semibold px-4 py-2 rounded-md shadow-md hover:bg-green-700 transition-colors duration-200">
                        <Plus size={20} />
                        <span>{isGlobalView ? "Add New Ticket" : "Add New Sub-Ticket"}</span>
                    </button>
                </Link> */}
            </div>

            {/* Sub-Tickets List Table */}
            <h3 className="text-xl font-semibold mb-4 text-gray-800 dark:text-gray-400">
                Total Sub-ticket: ({subTickets.length})
            </h3>
            
            {subTickets.length === 0 ? (
                <div className="text-center p-8 text-gray-400 italic bg-gray-800 rounded-lg">
                    {isGlobalView 
                        ? "There are currently no sub-tickets in the system." 
                        : `This parent ticket currently has no direct sub-tickets.`
                    }
                </div>
            ) : (
                <div className="overflow-x-auto">
                    <table className="min-w-full divide-y divide-gray-700">
                        <thead className="bg-gray-800 dark:bg-gray-800">
                            <tr>
                                <th className="px-4 py-3 text-left text-xs font-medium uppercase">Actions</th>
                                <th className="px-4 py-3 text-left text-xs font-medium uppercase">ID</th>
                                
                                {/* 🌟 PARENT ID COLUMN */}
                                <th className="px-4 py-3 text-left text-xs font-medium uppercase">Parent ID</th>
                                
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
                            {filteredTickets.map((ticket) => (
                                <tr key={ticket.project_id} className="hover:bg-white-600 dark:hover:bg-gray-700 transition-colors duration-150">
                                    
                                    {/* Actions */}
                                    <td className="px-4 py-4 text-center">
                                        <Link 
                                            href={`/project-house/add-sub-ticket/${ticket.project_id}`} 
                                            className="text-gray-400 hover:text-blue-400"
                                            title="View Details"
                                        >
                                            <Eye size={18} />
                                        </Link>
                                    </td>
                                    
                                    {/* ID */}
                                    <td className="px-4 py-4 text-blue-400">#{ticket.project_id}</td>
                                    
                                    {/* Parent ID */}
                                    <td className="px-4 py-4 text-gray-400">
                                        {/* Link to Parent Ticket if exists */}
                                        {ticket.parent_id ? (
                                            <Link href={`/project-house/sub-tickets/${ticket.parent_id}`} className="hover:underline">
                                                #{ticket.parent_id}
                                            </Link>
                                        ) : "—"}
                                    </td>
                                    
                                    {/* Project Name */}
                                    <td className="px-4 py-4 text-red-500">{ticket.project_name || "N/A"}</td>
                                    
                                    {/* Requester */}
                                    <td className="px-4 py-4 text-gray-800 dark:text-gray-400">{ownerLookup(ticket.requester_id, allUsers)}</td>
                                    
                                    {/* Owner */}
                                    <td className="px-4 py-4 text-gray-800 dark:text-gray-400">{ownerLookup(ticket.owner_id, allUsers)}</td>

                                    {/* Raised On */}
                                    <td className="px-4 py-4 text-gray-800 dark:text-gray-400">{formatDate(ticket.created_at)}</td>
                                    
                                    {/* Status */}
                                    <td className="px-4 py-4">
                                        <span className={`px-2 inline-flex text-xs leading-5 font-semibold rounded-full ${
                                            ticket.state === "approved" ? "bg-green-600/20 text-green-400" : 
                                            ticket.state === "raised" ? "bg-yellow-600/20 text-yellow-400" : 
                                            "bg-gray-600/20 text-gray-400"
                                        }`}>
                                            {ticket.status || ticket.state}
                                        </span>
                                    </td>
                                    
                                    {/* Deadline */}
                                    <td className="px-4 py-4 text-gray-800 dark:text-gray-400">{formatDate(ticket.deadline_date)}</td>
                                    
                                    {/* SKU/Qty column (Cloned from TicketPreview) */}

                                    <td className="px-4 py-4 text-sm align-top min-w-[180px]">
                                      <div className="flex flex-col space-y-2">
                                        {/* Show the first SKU */}
                                        {ticket.skus.slice(0, 1).map((s, i) => (
                                          <div
                                            key={i}
                                            className="flex justify-between items-center rounded-md bg-gray-50 dark:bg-gray-800 px-2 py-1 text-xs font-medium border border-gray-200 dark:border-gray-700"
                                          >
                                            <span className="text-gray-700 dark:text-gray-200 truncate">
                                              {skuLookup(s.sku_id)}
                                            </span>
                                            <span className="text-gray-900 dark:text-white font-semibold">{s.qty}</span>
                                          </div>
                                        ))}
                                    
                                        {/* 👁 View more SKUs */}
                                        {ticket.skus.length > 1 && (
                                          <Button
                                            size="xs"
                                            variant="ghost"
                                            className="text-blue-500 hover:text-blue-400 transition-all duration-150 text-xs self-start"
                                            onClick={() => {
                                              setViewSkus(ticket.skus);
                                              setViewTicketId(ticket.project_id);
                                              setSkuViewDialogOpen(true);
                                            }}
                                          >
                                            +{ticket.skus.length - 1} more
                                          </Button>
                                        )}
                                    
                                        {/* ✏️ Edit SKUs */}
                                        <button
                                          onClick={() => handleEditSkus(ticket)}
                                          className="flex items-center gap-1 text-yellow-500 hover:text-yellow-400 transition-all duration-150 text-xs font-medium self-start"
                                        >
                                          <Pencil size={14} /> Edit SKUs
                                        </button>
                                      </div>

                                    </td>
                                    
                                    {/* Remarks */}
                                    <td className="px-4 py-4 truncate text-gray-800 dark:text-gray-400">{ticket.remarks || "—"}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}

            {/* ✳️ View All SKUs Modal (Cloned from TicketPreview) */}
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

            {/* Existing SKU editor (Cloned from TicketPreview) */}
            <SkuQtyEditor
                open={skuDialogOpen}
                onClose={() => setSkuDialogOpen(false)}
                allSkus={allSkus}
                initialValues={editingSkus}
                onSave={handleSaveSkus}
            />
        </div>
    );
}