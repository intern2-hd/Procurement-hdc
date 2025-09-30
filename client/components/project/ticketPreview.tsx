"use client";

import React from 'react';
import Link from 'next/link'; // Import Link for navigation
import { TicketBifurcation } from '@/middleware/models/project-house/ticketBifurcation'; // Adjust path as needed
import { User } from '@/middleware/models/User';

interface TicketPreviewProps {
  tickets: TicketBifurcation[];
  allUsers: User[];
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

export default function TicketPreview({ tickets,allUsers }: TicketPreviewProps) {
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

  const ownerLookup = (id:number,allUsers:User[]) => {
    const user = allUsers.find((u)=> u.id === id);
    return user?.name || user?.email || `User#${id}`;
  }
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
            {tickets.map((ticket) => (
              <tr key={ticket.project_id} className="hover:bg-gray-700 transition-colors duration-150">
                {/* ID */}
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
                <td className="px-4 py-4 whitespace-nowrap text-sm">
                  {ticket.sku_id ? `SKU ${ticket.sku_id}` : 'N/A'} ({ticket.qty || 0} {ticket.uom || ''})
                </td>
                {/* Remarks */}
                <td className="px-4 py-4 text-sm max-w-xs truncate">
                  {ticket.remarks || '—'}
                </td>
                
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
