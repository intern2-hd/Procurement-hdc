"use client";

import React, { useEffect, useState } from "react";
import useSearchStore from "@/stores/searchStore";
import Link from "next/link";
import { TicketBifurcation } from "@/middleware/models/project-house/ticketBifurcation";
import { User } from "@/middleware/models/User";
import { Pencil, Eye } from "lucide-react";
import { Dialog, DialogContent, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import SkuQtyEditor from "./SkuQtyEditor";
import { Product, ProductsService } from "@/middleware";
import { TicketServices } from "@/middleware/services/project-house/ticketServices";

interface SkuQty {
  sku_id: number;
  qty: number;
}

interface TicketPreviewProps {
  tickets: TicketBifurcation[];
  allUsers: User[];
  onRefresh: () => void;
}

const formatDate = (dateString: string | null | undefined): string => {
  if (!dateString) return "N/A";
  try {
    return new Date(dateString).toLocaleDateString("en-GB");
  } catch {
    return dateString;
  }
};

export default function TicketPreview({ tickets, allUsers, onRefresh }: TicketPreviewProps) {
  const [allSkus, setAllSkus] = useState<Product[]>([]);
  const [skuDialogOpen, setSkuDialogOpen] = useState(false);
  const [editingSkus, setEditingSkus] = useState<SkuQty[]>([]);
  const [selectedTicketId, setSelectedTicketId] = useState<number | null>(null);

  // ✅ New state for "View All SKUs" modal
  const [skuViewDialogOpen, setSkuViewDialogOpen] = useState(false);
  const [viewSkus, setViewSkus] = useState<SkuQty[]>([]);
  const [viewTicketId, setViewTicketId] = useState<number | null>(null);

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

  const calculateSkuMetrics = (skus: SkuQty[]) => {
  if (!Array.isArray(skus) || skus.length === 0) {
    return {
      skuCount: 0,
      totalQty: 0,
    };
  }
  
  const totalQty = skus.reduce((sum, s) => sum + (s.qty || 0), 0);
  const skuCount = skus.length; // Since 'skus' is an array of unique sku_id/qty pairs

  return {
    skuCount,
    totalQty,
  };
};

  const searchTerm = useSearchStore((state) => state.searchTerm);

  const filteredTickets = React.useMemo(() => {
    const normalizedSearch = searchTerm.toLowerCase();
    return tickets.filter((ticket) => {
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
  }, [tickets, allUsers, searchTerm]);

  useEffect(() => {
    const loadData = async () => {
      try {
        const [skus] = await Promise.all([ProductsService.getAllProducts()]);
        setAllSkus(skus);
      } catch (error) {
        console.error("Error loading SKUs", error);
      }
    };
    loadData();
  }, []);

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
      await onRefresh();
      setSkuDialogOpen(false);
    } catch (error) {
      console.error("❌ Error updating SKUs", error);
    }
  };

  // ✅ Complete: openSkuModal to show SKUs in dialog
  // ✅ This replaces openSkuModal — it opens the existing SkuQtyEditor modal


  return (
    <div className="p-4 bg-white text-gray-900 dark:bg-gray-900 dark:text-white rounded-lg shadow-xl overflow-x-auto">
      <div className="flex justify-between items-center mb-6">
        <Link href="/project-house/add-ticket">
          <button className="flex items-center space-x-2 bg-blue-600 text-white font-semibold px-4 py-2 rounded-md shadow-md hover:bg-blue-700 transition-colors duration-200 transform hover:scale-[1.01]">
            <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
              <path
                fillRule="evenodd"
                d="M10 5a1 1 0 011 1v3h3a1 1 0 110 2h-3v3a1 1 0 11-2 0v-3H6a1 1 0 110-2h3V6a1 1 0 011-1z"
                clipRule="evenodd"
              />
            </svg>
            <span>Add New Ticket</span>
          </button>
        </Link>
        <h2 className="text-2xl font-bold">Ticket Preview</h2>
      </div>

      <div className="border-t border-gray-300 dark:border-gray-700 pt-6">
        <table className="min-w-full divide-y divide-gray-300 dark:divide-gray-700">
         <thead className="bg-gray-100 dark:bg-gray-800">
            <tr>
              <th className="px-4 py-3 text-left text-xs font-medium uppercase">Actions</th>
              <th className="px-4 py-3 text-left text-xs font-medium uppercase">ID</th>
              <th className="px-4 py-3 text-left text-xs font-medium uppercase">Project Name</th>
              <th className="px-4 py-3 text-left text-xs font-medium uppercase">Requester</th>
              <th className="px-4 py-3 text-left text-xs font-medium uppercase">Owner</th>
              <th className="px-4 py-3 text-left text-xs font-medium uppercase">Raised On</th>
              <th className="px-4 py-3 text-left text-xs font-medium uppercase">Status</th>
              <th className="px-4 py-3 text-left text-xs font-medium uppercase">Deadline</th>
              <th className="px-4 py-3 text-left text-xs font-medium uppercase">SKU Metrics</th>

              <th className="px-4 py-3 text-left text-xs font-medium uppercase">SKU/Qty</th>
              <th className="px-4 py-3 text-left text-xs font-medium uppercase">Remarks</th>
            </tr>
          </thead>

          <tbody className="divide-y divide-gray-300 dark:divide-gray-700">
            {filteredTickets.length > 0 ? (
              filteredTickets.map((ticket) => (
                <tr key={ticket.project_id} className="hover:bg-white-400 dark:hover:bg-gray-800 transition-colors duration-150">
                  <td className="px-4 py-4 text-center">
                    <Link href={`/project-house/add-sub-ticket/${ticket.project_id}`} className="text-gray-400 dark:text-black-400 hover:text-blue-400  dark:hover:text-blue-400">
                      <Eye size={18} />
                    </Link>
                  </td>
                  <td className="px-4 py-4 text-blue-400 dark:text-blue-400">#{ticket.project_id}</td>
                  <td className="px-4 py-4 text-red-500 dark:text-red-500">{ticket.project_name || "N/A"}</td>
                  <td className="px-4 py-4 text-gray-400 dark:text-gray-400">{ownerLookup(ticket.requester_id, allUsers)}</td>
                  <td className="px-4 py-4">{ownerLookup(ticket.owner_id, allUsers)}</td>
                  <td className="px-4 py-4 text-gray-400">{formatDate(ticket.created_at)}</td>
                  <td className="px-4 py-4">
                    <span
                      className={`px-2 inline-flex text-xs leading-5 font-semibold rounded-full ${
                        ticket.state === "approved"
                          ? "bg-green-600/20 text-green-400"
                          : ticket.state === "raised"
                          ? "bg-yellow-600/20 text-yellow-400"
                          : "bg-gray-600/20 text-gray-400"
                      }`}
                    >
                      {ticket.status || ticket.state}
                    </span>
                  </td>
                  <td className="px-4 py-4">{formatDate(ticket.deadline_date)}</td>

                  <td className="px-4 py-4 text-sm font-semibold">
                        {/* Calculate metrics and display */}
                        {(() => {
                            const metrics = calculateSkuMetrics(ticket.skus);
                            return (
                                <div className="flex flex-col">
                                    <span className="text-gray-600 dark:text-gray-500">
                                       Sku Count: <strong className="text-gray-800 dark:text-gray-200">{metrics.skuCount}</strong>
                                    </span>
                                    <span className="text-gray-400 dark:text-gray-500">
                                        Total Qty: <strong className="text-gray-800 dark:text-gray-200">{metrics.totalQty}</strong>
                                    </span>
                                </div>
                            );
                        })()}
                    </td>

                  {/* ✅ SKU/Qty column */}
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
      className="flex items-center text-yellow-400 dark:text-yellow-300 hover:text-yellow-300 mt-1 text-xs"
    >
      <Pencil size={14} className="mr-1" /> Edit SKUs
    </button>
  </div>
</td>


                  <td className="px-4 py-4 truncate">{ticket.remarks || "—"}</td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan={9} className="px-4 py-4 text-center text-gray-400 italic">
                  No tickets match your search.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* ✳️ View All SKUs Modal */}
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

      {/* Existing SKU editor */}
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
