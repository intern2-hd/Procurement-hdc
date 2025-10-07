"use client";

import React, { useEffect, useState } from 'react';
import useSearchStore from "@/stores/searchStore";
import Link from 'next/link'; // Import Link for navigation
import { TicketBifurcation } from '@/middleware/models/project-house/ticketBifurcation'; // Adjust path as needed
import { User } from '@/middleware/models/User';
import { Pencil } from 'lucide-react';

import { Dialog, DialogContent, DialogTitle, DialogFooter } from '@/components/ui/dialog'; 
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import SkuQtyEditor from './SkuQtyEditor';
import { Product, ProductsService } from '@/middleware';
import { TicketServices } from '@/middleware/services/project-house/ticketServices';

interface TicketPreviewProps {
  tickets: TicketBifurcation[];
  allUsers: User[];
  onRefresh: () => void;   // ✅ add this
}


// Helper to format date strings
const formatDate = (dateString: string | null | undefined): string => {
  if (!dateString) return 'N/A';
  try {
    return new Date(dateString).toLocaleDateString('en-GB');
  } catch {
    return dateString;
  }
};

export default function TicketPreview({ tickets,allUsers,onRefresh}: TicketPreviewProps) {


  
  if (!tickets || tickets.length === 0) {
    return (
      
      <div className="p-6 bg-gray-900 text-white rounded-lg shadow-xl">
        {/* Button Container (Top Left) */}
        <div className="mb-6 flex justify-start">
          <Link href="/project-house/add-ticket">
            <button
              className="flex items-center space-x-2 bg-blue-600 text-white font-semibold px-4 py-2 rounded-md shadow-md 
                         hover:bg-blue-700 transition-colors duration-200 transform hover:scale-[1.01]"
            >
              {/* Plus Icon */}
              <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
                <path fillRule="evenodd" d="M10 5a1 1 0 011 1v3h3a1 1 0 110 2h-3v3a1 1 0 11-2 0v-3H6a1 1 0 110-2h3V6a1 1 0 011-1z" clipRule="evenodd" />
              </svg>
              <span>Add New Ticket</span>
            </button>
          </Link>
        </div>
        
        {/* Empty State Content */}
        <div className="text-center p-8 text-gray-500 border-t border-gray-700">
          No tickets have been raised yet.
        </div>
      </div>
    );
  }

  const skuLookup = (id: number) => {
  const sku = allSkus.find(s => s.id === id);
  return sku ? `${sku.sku} (${sku.unit_of_measure})` : `SKU#${id}`;
};


  

  const ownerLookup = (id:number,allUsers:User[]) => {
    const user = allUsers.find((u)=> u.id === id);
    return user?.name || user?.email || `User#${id}`;
  }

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


  const [allSkus,setAllSkus] = useState<Product[]>([]);

  useEffect(() => {
      const loadData = async () => {
        try {
          // Fetch products and users concurrently
          const [allSkus] = await Promise.all([
            ProductsService.getAllProducts(),
            
          ]);
  
           // Retaining original log for context
          console.log(allSkus,"allSkus,mmmmmmkkklll"); // Retaining original log for context
          
          
          setAllSkus(allSkus);
        } catch (error) {
          console.error("Error loading dropdowns", error);
          // Handle error state gracefully if needed
        } finally {
          
        }
      };
      loadData();
    }, []);
  
   const [skuDialogOpen, setSkuDialogOpen] = useState(false);
   const [editingSkus, setEditingSkus] = useState<SkuQty[]>([]);
   const [selectedTicketId, setSelectedTicketId] = useState<number | null>(null);

const handleEditSkus = (ticket: TicketBifurcation) => {
  setSelectedTicketId(ticket.project_id);

  // ✅ Ensure it's always an array for editor
  const skusArray = Array.isArray(ticket.sku_id)
    ? ticket.sku_id
    : ticket.sku_id
      ? [{ sku_id: ticket.sku_id, qty: ticket.qty || 0 }]
      : [];

  setEditingSkus(skusArray);
  setSkuDialogOpen(true);
};


const handleSaveSkus = async (values: SkuQty[]) => {
  if (!selectedTicketId) return;

  try {
    console.log("Saving SKUs for Ticket ID:", selectedTicketId, values);
    await TicketServices.updateTicketSkus(selectedTicketId, values);

    // ✅ Refresh tickets list from backend
    await onRefresh();

    setSkuDialogOpen(false);
  } catch (error) {
    console.error("❌ Error updating SKUs", error);
  }
};




  return (
    <div className="p-4 bg-gray-900 text-white rounded-lg shadow-xl overflow-x-auto">
      
      <div className="flex justify-between items-center mb-6">
        {/* 1. Button (Top Left) */}
        <Link href="/project-house/add-ticket">
          <button
            className="flex items-center space-x-2 bg-blue-600 text-white font-semibold px-4 py-2 rounded-md shadow-md 
                       hover:bg-blue-700 transition-colors duration-200 transform hover:scale-[1.01]"
          >
            {/* Plus Icon */}
            <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
              <path fillRule="evenodd" d="M10 5a1 1 0 011 1v3h3a1 1 0 110 2h-3v3a1 1 0 11-2 0v-3H6a1 1 0 110-2h3V6a1 1 0 011-1z" clipRule="evenodd" />
            </svg>
            <span>Add New Ticket</span>
          </button>
        </Link>
        
        {/* 2. Title (Aligned Right or Centered) */}
        <h2 className="text-2xl font-bold">
          Ticket Preview
        </h2>
      </div>

      <div className="border-t border-gray-700 pt-6">
        <table className="min-w-full divide-y divide-gray-700">
          <thead className="bg-gray-800">
            <tr>
              <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider">
                ID
              </th>
              <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider">
                Project Name
              </th>
              <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider">
                Requester Name
              </th>
              <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider">
                Owner Name
              </th>
               <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider">
                Raised On
              </th>
              <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider">
                Status
              </th>
              <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider">
                Deadline
              </th>
              <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider">
                SKU/Qty
              </th>
              <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider">
                Remarks
              </th>
             
            </tr>
          </thead>

          <tbody className="divide-y divide-gray-700">
          {filteredTickets.length > 0 ? (
    filteredTickets.map((ticket) => (
      <tr key={ticket.project_id} className="hover:bg-gray-700 transition-colors duration-150">
        <td className="px-4 py-4 whitespace-nowrap text-sm font-medium text-blue-400">
                  #{ticket.project_id}
                </td>
                {/* project name */}
                <td className="px-4 py-4 whitespace-nowrap text-sm font-medium text-red-500">
                  {ticket.project_name || "N/A"}
                </td>
                {/* Requester name */}
                <td className="px-4 py-4 whitespace-nowrap text-sm">
                  {ownerLookup(ticket.requester_id,allUsers)}
                </td>
                {/* Owner */}
                <td className="px-4 py-4 whitespace-nowrap text-sm">
                  {ownerLookup(ticket.owner_id,allUsers)}
                </td>
                {/* Raised On */}
                <td className="px-4 py-4 whitespace-nowrap text-sm text-gray-400">
                  {formatDate(ticket.created_at)}
                </td>
                {/* Status */}
                <td className="px-4 py-4 whitespace-nowrap">
                  <span 
                    className={`px-2 inline-flex text-xs leading-5 font-semibold rounded-full ${
                      ticket.state === 'approved' ? 'bg-green-600/20 text-green-400' : 
                      ticket.state === 'raised' ? 'bg-yellow-600/20 text-yellow-400' : 
                      'bg-gray-600/20 text-gray-400'
                    }`}
                  >
                    {ticket.status || ticket.state}
                  </span>
                </td>
                {/* Deadline */}
                <td className="px-4 py-4 whitespace-nowrap text-sm">
                  {formatDate(ticket.deadline_date)}
                </td>
                {/* SKU/Qty */}
                <td className="px-4 py-4 whitespace-nowrap text-sm align-top">
  <div className="flex flex-col space-y-1">
    {ticket.skus && ticket.skus.length > 0 ? (
      ticket.skus.map((s: any, idx: number) => (
        <div key={idx} className="flex justify-between">
          <span>{skuLookup(s.sku_id)}</span>
          <span>{s.qty} {s.uom || ""}</span>
        </div>
      ))
    ) : (
      <span className="text-gray-400">N/A</span>
    )}

    {/* Edit button below the list */}
    <Button
      size="sm"
      variant="outline"
      className="mt-2 self-start"
      onClick={() => handleEditSkus(ticket)}
    >
      <Pencil size={14} />
    </Button>
  </div>
</td>




                {/* Remarks */}
                <td className="px-4 py-4 text-sm max-w-xs truncate">
                  {ticket.remarks || '—'}
                </td>
      </tr>
    ))
  ) : (
    <tr>
      <td
        colSpan={9} // match the number of table columns
        className="px-4 py-4 text-center text-gray-400 italic"
      >
        No tickets match your search.
      </td>
    </tr>
  )}
  </tbody>
        </table>
      </div>
      
      <SkuQtyEditor
  open={skuDialogOpen}
  onClose={() => setSkuDialogOpen(false)}
  allSkus={allSkus} // fetched in AddTicketPage
  initialValues={editingSkus}
  onSave={handleSaveSkus}
/>
 </div>
 );
  
}
