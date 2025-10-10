"use client";

import { useState, useCallback } from "react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Command,
  CommandInput,
  CommandList,
  CommandEmpty,
  CommandGroup,
  CommandItem,
} from "@/components/ui/command";
import { Card, CardContent } from "@/components/ui/card";
import { Check, ChevronsUpDown, ChevronDown, ChevronRight, Plus, Trash, CheckCircle } from "lucide-react";
import { cn } from "@/lib/utils";
// Assuming these imports work
import { TicketServices } from "@/middleware/services/project-house/ticketServices"; 
import { toast } from "sonner";
import { SubProjectServices } from "@/middleware/services/project-house/subProjectServices";

// --- INTERFACE DEFINITIONS (Keeping these consistent) ---

interface User {
  id: string;
  name: string | null;
  email: string;
}

interface SKU {
  id: string;
  sku_id: string;
  sku_name: string;
  qty: number;
}

interface Ticket {
  ticket_id: string;
  project_name: string;
  requester_name: string;
  owner_name: string;
  skus: SKU[];
}

interface SubTicketTableProps {
  tickets: Ticket[];
  allUsers: User[];
  projectId: string;
}

// --- SUBTICKET TABLE COMPONENT ---

export default function SubTicketTable({ tickets, allUsers, projectId }: SubTicketTableProps) {
  const [expandedTickets, setExpandedTickets] = useState<string[]>([]);
  const [assignments, setAssignments] = useState<any>({});
  
  const [openPopover, setOpenPopover] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState<{ [key: string]: string }>({});
  
  // State to track which SKU rows have been saved. Key format: "ticketId-skuId"
  const [savedSKUs, setSavedSKUs] = useState<{ [key: string]: boolean }>({}); 

  const toggleTicket = (ticketId: string) => {
    setExpandedTickets((prev) =>
      prev.includes(ticketId)
        ? prev.filter((id) => id !== ticketId)
        : [...prev, ticketId]
    );
  };

  const addAssignmentRow = (ticketId: string, skuId: string) => {
    const key = `${ticketId}-${skuId}`;
    setAssignments((prev) => {
      const existing = prev[key] || [];
      // Clear saved state when a new row is added
      setSavedSKUs((prevSaved) => ({ ...prevSaved, [key]: false }));
      return {
        ...prev,
        [key]: [...existing, { user: null, qty: 1 }],
      };
    });
  };

  const removeAssignmentRow = (ticketId: string, skuId: string, index: number) => {
    const key = `${ticketId}-${skuId}`;
    setAssignments((prev) => {
        const updatedAssignments = {
            ...prev,
            [key]: prev[key].filter((_: any, i: number) => i !== index),
        };
        // Clear saved state when a row is removed
        setSavedSKUs((prevSaved) => ({ ...prevSaved, [key]: false }));
        return updatedAssignments;
    });
  };

  /**
   * FIX: Refactored to use a consistent state key: `${ticketId}-${skuId}`.
   * The confusing 'id' parameter has been removed from the signature.
   */
  const handleAssignChange = (
    ticketId: string,
    skuId: string, // Corresponds to sku.sku_id
    index: number,
    field: "user" | "qty",
    value: any
  ) => {
    const key = `${ticketId}-${skuId}`; // <-- FIX: Consistent state key
    setAssignments((prev) => {
      const updated = [...(prev[key] || [])];
      // Ensure quantity is never set below 0, unless it's being cleared for typing
      const finalValue = field === 'qty' ? Math.max(0, Number(value)) : value;
      updated[index] = { ...updated[index], [field]: finalValue };
      return { ...prev, [key]: updated };
    });
    // Clear saved state whenever an assignment changes
    setSavedSKUs((prev) => ({ ...prev, [key]: false }));
  };

  const handleSaveAssignments = async (ticketId: string, skuId: string) => {
    const key = `${ticketId}-${skuId}`;
    const rows = assignments[key] || [];

    // Map and filter for valid assignments, converting to API format
    const validAssignments = rows
      .filter((r: any) => r.user && r.qty > 0)
      .map((r: any) => ({
        assigned_to: r.user.id,
        assigned_qty: Number(r.qty),
        created_by: 1, // **TO-DO: Replace with actual logged-in user ID**
      }));

    if (validAssignments.length === 0) {
      toast.error("Please assign at least one user with quantity.");
      return;
    }

    const payload = {
      project_id: Number(projectId),
      ticket_sku_id: Number(skuId), // Assuming this SKU ID is what the API expects
      sub_projects: validAssignments,
    };

    try {
      await SubProjectServices.createSubProject(payload);

      // ✅ Mark this SKU as saved
      setSavedSKUs((prev) => ({ ...prev, [key]: true }));

      toast.success("Assignments saved!");
    } catch (err) {
      console.error(err);
      toast.error("Failed to save assignments.");
    }
  };

  const handlePreview = () => {
    // **TO-DO: Implement actual navigation logic here**
    console.log("Navigating to Sub-Project Preview Page for Project:", projectId);
    toast.info("Navigating to Sub-Project Preview...");
    // Example: router.push(`/projects/${projectId}/sub-project-preview`);
  };

  // --- RENDER FUNCTION ---

  return (
    <div className="space-y-6">
      <h2 className="text-xl font-semibold mb-4">Sub-Project Assignment</h2>

      {(tickets || []).map((ticket) => (
        <Card key={ticket.ticket_id} className="bg-gray-800 text-white">
          <CardContent className="p-4">
            {/* Level 1: Ticket Header */}
            <div
              className="flex justify-between items-center cursor-pointer select-none"
              onClick={() => toggleTicket(String(ticket.ticket_id))}
            >
              <div>
                <div className="font-semibold text-lg">{ticket.project_name}</div>
                <div className="text-sm text-gray-400">
                  Requester: {ticket.requester_name} • Owner: {ticket.owner_name}
                </div>
              </div>
              {expandedTickets.includes(String(ticket.ticket_id)) ? (
                <ChevronDown className="h-5 w-5" />
              ) : (
                <ChevronRight className="h-5 w-5" />
              )}
            </div>

            {/* Level 2: SKU Table */}
            {expandedTickets.includes(String(ticket.ticket_id)) && (
              <div className="mt-4 overflow-x-auto">
                <Table className="text-white">
                  <TableHeader>
                    <TableRow className="border-gray-700">
                      <TableHead className="text-gray-300">SKU Name</TableHead>
                      <TableHead className="text-gray-300 text-center">
                        Requested Qty
                      </TableHead>
                      <TableHead className="text-gray-300 text-center">
                        Assigned Rows
                      </TableHead>
                      <TableHead></TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {(ticket.skus || []).map((sku) => {
                      const key = `${ticket.ticket_id}-${sku.sku_id}`;
                      const rows = assignments[key] || [];
                      const isSaved = savedSKUs[key] === true;

                      return (
                        <TableRow key={sku.sku_id} className="border-gray-700">
                          <TableCell>{sku.sku_name}</TableCell>
                          <TableCell className="text-center">
                            {sku.qty}
                          </TableCell>
                          <TableCell>
                            <div className="space-y-2">
                              {rows.map((row: any, index: number) => {
                                const popKey = `${key}-${index}`;
                                const userName = row.user?.name || row.user?.email || 'Select User';

                                return (
                                  <div
                                    key={index}
                                    // Adjusted spacing for better alignment
                                    className="flex items-center space-x-2" 
                                  >
                                    <Popover
                                      open={openPopover === popKey}
                                      onOpenChange={(isOpen) => {
                                        setOpenPopover(isOpen ? popKey : null);
                                        if (!isOpen) {
                                          setSearchQuery((prev) => ({ ...prev, [popKey]: "" }));
                                        }
                                      }}
                                    >
                                      <PopoverTrigger asChild>
                                        <Button
                                          variant="outline"
                                          role="combobox"
                                          // Adjusted width for long emails
                                          className="w-72 max-w-xs justify-between bg-gray-700 border-gray-600 text-white" 
                                        >
                                          <span className="truncate block max-w-full"> 
                                            {row.user?.email || "Select User"}
                                          </span>
                                          <ChevronsUpDown className="ml-2 h-4 w-4 opacity-50 shrink-0" />
                                        </Button>
                                      </PopoverTrigger>
                                      {/* Adjusted Popover Content width to match button */}
                                      <PopoverContent className="w-72 p-0 bg-gray-800 border-gray-600">
                                        <Command>
                                          <CommandInput
                                            placeholder="Search User..."
                                            value={searchQuery[popKey] || ""} 
                                            onValueChange={(val) =>
                                              setSearchQuery((prev) => ({
                                                ...prev,
                                                [popKey]: val,
                                              }))
                                            }
                                          />
                                          <CommandList>
                                            <CommandEmpty>No users found.</CommandEmpty>
                                            <CommandGroup>
                                            {allUsers.length === 0 && (
                                                <CommandItem disabled>
                                                    No users passed to the component.
                                                </CommandItem>
                                            )}
                                            {allUsers.map((user) => (
                                                <CommandItem
                                                    key={user.id}
                                                    // Ensure null name is handled for search value
                                                    value={`${user.name || ''} ${user.email}`} 
                                                    onSelect={() => {
                                                        /**
                                                         * FIX: Updated call to match the new 4-argument signature.
                                                         * sku.id argument is removed.
                                                         */
                                                        handleAssignChange(
                                                            ticket.ticket_id,
                                                            sku.sku_id,
                                                            index,
                                                            "user",
                                                            user
                                                        );
                                                        setOpenPopover(null);
                                                    }}
                                                >
                                                    <Check
                                                        className={cn(
                                                            "mr-2 h-4 w-4",
                                                            row.user?.id === user.id ? "opacity-100" : "opacity-0"
                                                        )}
                                                    />
                                                    {/* Display name or email if name is null */}
                                                    {user.name || user.email} ({user.email})
                                                </CommandItem>
                                            ))}
                                            </CommandGroup>
                                          </CommandList>
                                        </Command>
                                      </PopoverContent>
                                    </Popover>

                                    <Input
                                      type="number"
                                      className="w-20 bg-gray-900 text-white border-gray-600"
                                      value={row.qty === 0 ? "" : row.qty || ""}
                                      onChange={(e) =>
                                        /**
                                         * FIX: Updated call to match the new 4-argument signature.
                                         * The index and field arguments are now correctly positioned.
                                         */
                                        handleAssignChange(
                                            ticket.ticket_id,
                                            sku.sku_id,
                                            index,
                                            "qty",
                                            e.target.value === "" ? 0 : Number(e.target.value)
                                        )
                                      }
                                      onBlur={(e) =>
                                        /**
                                         * FIX: Updated call to match the new 4-argument signature.
                                         * The index and field arguments are now correctly positioned.
                                         */
                                        handleAssignChange(
                                            ticket.ticket_id,
                                            sku.sku_id,
                                            index,
                                            "qty",
                                            Math.max(1, Number(e.target.value) || 1) // Enforce min 1 on blur
                                        )
                                      }
                                    />

                                    <Button
                                      variant="ghost"
                                      size="icon"
                                      className="text-red-400 hover:text-red-300"
                                      onClick={() =>
                                        removeAssignmentRow(
                                            ticket.ticket_id,
                                            sku.sku_id,
                                            index
                                        )
                                      }
                                      disabled={isSaved} // Disable removal if saved
                                    >
                                      <Trash className="h-4 w-4" />
                                    </Button>
                                  </div>
                                );
                              })}

                              <Button
                                variant="secondary"
                                size="sm"
                                className="bg-gray-700 text-white border-gray-600 mt-1"
                                onClick={() =>
                                  addAssignmentRow(
                                      ticket.ticket_id,
                                      sku.sku_id
                                  )
                                }
                                disabled={isSaved} // Disable adding new rows if saved
                              >
                                <Plus className="h-4 w-4 mr-1" /> Add Row
                              </Button>
                            </div>
                          </TableCell>
                          <TableCell className="text-center">
                            {/* Conditional Rendering of Save Button */}
                            <Button
                              variant={isSaved ? "outline" : "default"}
                              size="sm"
                              disabled={isSaved}
                              onClick={() =>
                                handleSaveAssignments(
                                    ticket.ticket_id,
                                    sku.sku_id
                                )
                              }
                            >
                              {isSaved ? (
                                <span className="flex items-center text-green-400">
                                    <CheckCircle className="h-4 w-4 mr-1" /> Saved
                                </span>
                              ) : (
                                "Save"
                              )}
                            </Button>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
      ))}

      {/* --- Sub-Project Preview Button --- */}
      <div className="pt-6">
        <Button
          variant="secondary"
          size="lg"
          onClick={handlePreview}
          className="w-full text-lg bg-indigo-600 hover:bg-indigo-700 text-white"
        >
          View Sub-Project Preview
        </Button>
      </div>
    </div>
  );
}