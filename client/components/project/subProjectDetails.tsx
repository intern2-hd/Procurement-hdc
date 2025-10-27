"use client";
import React, { useState } from "react";
import Link from "next/link";
import { User } from "@/middleware/models/User";
import { Product } from "@/middleware";
import {
  Package,
  Clock,
  PlusCircle,
  ArrowLeftRight,
  Eye,
  List,
  Pencil,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import SkuQtyEditor from "./SkuQtyEditor";
import { TicketServices } from "@/middleware/services/project-house/ticketServices";

// --- Interfaces ---
interface TicketAndSubTickets {
  project_id: number;
  project_name: string;
  owner_id: number;
  requester_id: number;
  parent_id: number | null;
  status: string;
  deadline_date: string;
  remarks: string;
  ticket_type: string;
  created_at: string;
  skus: {
    sku_id: number;
    sku_name: string;
    qty: number;
    completion_qty: number;
  }[];
  sub_tickets: TicketAndSubTickets[];
}

interface SubProjectDetailsProps {
  subTickets: TicketAndSubTickets;
  allUsers: User[];
  allSkus: Product[];
  onRefresh?: () => void;
}

interface SkuQty {
  sku_id: number;
  qty: number;
}

// --- Helpers ---
const getStatusVariant = (status: string) => {
  if (status === "Completed") return "success";
  if (status === "In-Progress") return "default";
  if (status === "New" || status === "raised") return "secondary";
  if (status === "Cancelled") return "destructive";
  return "outline";
};

const getUserName = (id: number | null, allUsers: User[]) => {
  if (!id) return "Unassigned";
  const user = allUsers.find((u) => u.id === id);
  if (user?.name) return user.name;
  if (user?.email) return user.email.split("@")[0];
  return `User#${id}`;
};

const getSkuName = (skuId: number, allSkus: Product[], fallbackName?: string) => {
  if (!skuId) return "SKU N/A";
  if (fallbackName) return fallbackName;
  const product = allSkus.find((p) => p.id === skuId);
  if (product?.sku) return product.sku;
  return `SKU#${skuId}`;
};

// --- Main Component ---
export default function SubProjectDetails({
  subTickets,
  allUsers,
  allSkus,
  onRefresh,
}: SubProjectDetailsProps) {
  const mainTicket = subTickets;
  const children = mainTicket?.sub_tickets || [];

  // Dialog states
  const [skuViewDialogOpen, setSkuViewDialogOpen] = useState(false);
  const [completionViewDialogOpen, setCompletionViewDialogOpen] = useState(false);
  const [viewSkus, setViewSkus] = useState<any[]>([]);
  const [viewTicketId, setViewTicketId] = useState<number | null>(null);

  const [skuDialogOpen, setSkuDialogOpen] = useState(false);
  const [editingSkus, setEditingSkus] = useState<SkuQty[]>([]);
  const [selectedTicketId, setSelectedTicketId] = useState<number | null>(null);

  const skuLookup = (skuId: number) => {
    const product = allSkus.find((p) => p.id === skuId);
    return product?.sku || `SKU#${skuId}`;
  };

  const handleViewSkus = (ticket: TicketAndSubTickets, isCompletion = false) => {
    setViewSkus(ticket.skus);
    setViewTicketId(ticket.project_id);
    if (isCompletion) setCompletionViewDialogOpen(true);
    else setSkuViewDialogOpen(true);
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
      if (onRefresh) {
        await onRefresh();
      }
      setSkuDialogOpen(false);
    } catch (error) {
      console.error("❌ Error updating SKUs", error);
    }
  };

  return (
    <div className="p-6 space-y-8 bg-gray-50 dark:bg-gray-900 min-h-screen transition-colors duration-300">
      {/* Header */}
      <div className="flex justify-between items-center">
        <h1 className="text-3xl font-bold text-gray-900 dark:text-white border-b pb-3">
          Project Details: {mainTicket.project_name} (#{mainTicket.project_id})
        </h1>
        <div className="flex space-x-3">
          <Link href={`/project-house/add-sub-ticket/${mainTicket.project_id}`}>
            <Button className="bg-green-600 hover:bg-green-700 text-white">
              <PlusCircle className="h-4 w-4 mr-1" /> Add Sub-Ticket
            </Button>
          </Link>
          <Link href={`/project-house/sub_project/`}>
            <Button
              variant="outline"
              className="text-blue-500 border-blue-500 hover:bg-blue-900/20"
            >
              <ArrowLeftRight className="h-4 w-4 mr-1" /> Sub Project Page
            </Button>
          </Link>
        </div>
      </div>

      {/* Main Ticket Overview */}
      <Card className="shadow-lg border-l-4 border-l-blue-500 dark:bg-gray-800 rounded-2xl">
        <CardHeader className="flex justify-between items-center">
          <CardTitle className="text-2xl text-blue-400 flex items-center">
            <Package className="mr-2 h-6 w-6" />
            Main Project Overview
          </CardTitle>
          <Badge
            variant={getStatusVariant(mainTicket.status)}
            className="px-3 py-1"
          >
            {mainTicket.status}
          </Badge>
        </CardHeader>
        <CardContent className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-4">
          <div>
            <p className="text-sm text-gray-400">Owner</p>
            <p className="text-lg font-semibold text-gray-500">
              {getUserName(mainTicket.owner_id, allUsers)}
            </p>
          </div>
          <div>
            <p className="text-sm text-gray-400">Requester</p>
            <p className="text-lg font-semibold text-gray-500">
              {getUserName(mainTicket.requester_id, allUsers)}
            </p>
          </div>
          <div>
            <p className="text-sm text-gray-400">Deadline</p>
            <p className="text-lg font-semibold text-gray-500 flex items-center">
              <Clock className="h-4 w-4 mr-1 text-red-500" />
              {new Date(mainTicket.deadline_date).toLocaleDateString()}
            </p>
          </div>
          <div className="md:col-span-3">
            <p className="text-sm text-gray-400">Remarks</p>
            <p className="text-base italic text-gray-700 dark:text-gray-300">
              {mainTicket.remarks || "No remarks provided."}
            </p>
          </div>
        </CardContent>
      </Card>

      {/* Subtickets Table */}
      <div className="mt-8">
        <h2 className="text-2xl font-bold text-gray-900 dark:text-white mb-4">
          Sub-Tickets ({children.length})
        </h2>

        {children.length === 0 ? (
          <div className="text-center py-10 border-dashed border-2 rounded-2xl dark:border-gray-700 dark:text-gray-400 bg-gray-100/40 dark:bg-gray-800/40 mt-4">
            <p>No sub-tickets yet.</p>
            <Link href={`/project-house/add-sub-ticket/${mainTicket.project_id}`}>
              <Button
                variant="outline"
                className="mt-4 border-green-600 text-green-600 hover:bg-green-900/20"
              >
                <PlusCircle className="mr-2 h-4 w-4" /> Add New Sub-Ticket
              </Button>
            </Link>
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border dark:border-gray-700">
            <Table>
              <TableHeader>
                <TableRow className="bg-gray-100 dark:bg-gray-800/60 text-gray-900 dark:text-gray-200">
                  <TableHead>Actions</TableHead>
                  <TableHead>ID</TableHead>
                  <TableHead>Ticket Type</TableHead>
                  <TableHead>Project Name</TableHead>
                  <TableHead>Requester</TableHead>
                  <TableHead>Owner</TableHead>
                  <TableHead>Raised On</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Deadline</TableHead>
                  <TableHead>SKU Metrics</TableHead>
                  <TableHead>SKU / Qty</TableHead>
                  <TableHead>Completion Qty</TableHead>
                  <TableHead>Remarks</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {children.map((ticket, i) => {
                  const skuCount = ticket.skus.length;
                  const totalQty = ticket.skus.reduce(
                    (sum, s) => sum + (s.qty || 0),
                    0,
                  );
                  const totalCompleted = ticket.skus.reduce(
                    (sum, s) => sum + (s.completion_qty || 0),
                    0,
                  );
                  return (
                    <TableRow
                      key={`${ticket.project_id}-${i}`}
                      className="hover:bg-gray-50 dark:hover:bg-gray-800 transition"
                    >
                      <TableCell>
                        <div className="flex gap-2">
                          <Link
                            href={`/project-house/sub_project/${ticket.project_id}`}
                          >
                            <Button
                              size="icon"
                              variant="ghost"
                              className="text-blue-600 dark:text-blue-400"
                              title="View"
                            >
                              <Eye className="h-4 w-4" />
                            </Button>
                          </Link>
                          <Link
                            href={`/project-house/add-sub-ticket/${ticket.project_id}`}
                          >
                            <Button
                              size="icon"
                              variant="ghost"
                              className="text-green-600 dark:text-green-400"
                              title="Add Sub-Ticket"
                            >
                              <PlusCircle className="h-4 w-4" />
                            </Button>
                          </Link>
                        </div>
                      </TableCell>

                      <TableCell>#{ticket.project_id}</TableCell>
                      <TableCell>{ticket.ticket_type}</TableCell>
                      <TableCell className="text-blue-500 dark:text-blue-400 font-medium">
                        {ticket.project_name}
                      </TableCell>
                      <TableCell>
                        {getUserName(ticket.requester_id, allUsers)}
                      </TableCell>
                      <TableCell>
                        {getUserName(ticket.owner_id, allUsers)}
                      </TableCell>
                      <TableCell>
                        {new Date(ticket.created_at).toLocaleDateString()}
                      </TableCell>
                      <TableCell>
                        <Badge variant={getStatusVariant(ticket.status)}>
                          {ticket.status}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        {new Date(ticket.deadline_date).toLocaleDateString()}
                      </TableCell>
                      <TableCell>
                        {(() => {
                          const metrics = calculateSkuMetrics(ticket.skus);
                          return (
                            <div className="flex flex-col space-y-2">
                              {/* SKU Count */}
                              <div className="flex justify-between items-center text-xs font-medium bg-gray-50 dark:bg-gray-900 rounded-md px-2 py-1">
                                <span className="text-gray-600 dark:text-gray-400">
                                  SKU Count:
                                </span>
                                <span className="text-gray-900 dark:text-gray-100 font-semibold">
                                  {metrics.skuCount}
                                </span>
                              </div>

                              {/* Total Qty */}
                              <div className="flex justify-between items-center text-xs font-medium bg-gray-50 dark:bg-gray-900 rounded-md px-2 py-1">
                                <span className="text-gray-600 dark:text-gray-400">
                                  Total Qty:
                                </span>
                                <span className="text-gray-900 dark:text-gray-100 font-semibold">
                                  {metrics.totalQty}
                                </span>
                              </div>
                            </div>
                          );
                        })()}
                      </TableCell>

                      {/* SKU / Qty */}
                      <TableCell className="align-top min-w-[180px]">
                        <div className="flex flex-col space-y-2">
                          {/* Show only first SKU */}
                          {ticket.skus.slice(0, 1).map((s, i) => (
                            <div
                              key={i}
                              className="flex justify-between items-center rounded-md bg-gray-50 dark:bg-gray-800 px-2 py-1 text-xs font-medium border border-gray-200 dark:border-gray-700"
                            >
                              <span className="text-gray-700 dark:text-gray-200 truncate">
                                {skuLookup(s.sku_id)}
                              </span>
                              <span className="text-gray-900 dark:text-white font-semibold">
                                {s.qty}
                              </span>
                            </div>
                          ))}

                          {/* 👁 View More SKUs */}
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

                          {/* ✏️ Edit SKUs (optional future expansion) */}
                          <button
                            onClick={() => handleEditSkus(ticket)}
                            className="flex items-center gap-1 text-yellow-500 hover:text-yellow-400 transition-all duration-150 text-xs font-medium self-start"
                          >
                            <Pencil size={14} /> Add SKUs
                          </button>
                        </div>
                      </TableCell>

                      {/* Completion Qty */}
                      <TableCell className="text-green-600 dark:text-green-400">
                        <div>
                          <p>{totalCompleted}</p>
                          {skuCount > 1 && (
                            <Button
                              variant="link"
                              size="sm"
                              className="text-blue-500 p-0"
                              onClick={() => handleViewSkus(ticket, true)}
                            >
                              <List className="h-3 w-3 mr-1" /> View All
                            </Button>
                          )}
                        </div>
                      </TableCell>

                      <TableCell className="text-gray-500 dark:text-gray-300 italic">
                        {ticket.remarks || "—"}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </div>

      {/* ✳️ View All SKUs Modal (Total Qty) */}
      <Dialog open={skuViewDialogOpen} onOpenChange={setSkuViewDialogOpen}>
        <DialogContent className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl shadow-xl max-w-md">
          <DialogTitle className="text-base font-semibold text-gray-900 dark:text-gray-100 mb-2">
            All SKUs (Qty) for Ticket #{viewTicketId}
            <span className="text-sm text-gray-500 dark:text-gray-400 ml-2">
              (Total: {viewSkus.length})
            </span>
          </DialogTitle>
          <div className="max-h-80 overflow-y-auto mt-3 space-y-2 pr-1">
            {viewSkus.map((s, i) => (
              <div
                key={i}
                className="flex justify-between items-center bg-gray-50 dark:bg-gray-800 px-3 py-1.5 rounded-md text-xs border border-gray-200 dark:border-gray-700"
              >
                <span className="text-gray-700 dark:text-gray-200 truncate">
                  {skuLookup(s.sku_id)}
                </span>
                <span className="text-gray-900 dark:text-white font-semibold">
                  {s.qty}
                </span>
              </div>
            ))}
          </div>
        </DialogContent>
      </Dialog>

      {/* ✳️ View All SKUs Modal (Completion Qty) */}
      <Dialog
        open={completionViewDialogOpen}
        onOpenChange={setCompletionViewDialogOpen}
      >
        <DialogContent className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl shadow-xl max-w-md">
          <DialogTitle className="text-base font-semibold text-gray-900 dark:text-gray-100 mb-2">
            All SKUs (Completion) for Ticket #{viewTicketId}
            <span className="text-sm text-gray-500 dark:text-gray-400 ml-2">
              (Total: {viewSkus.length})
            </span>
          </DialogTitle>
          <div className="max-h-80 overflow-y-auto mt-3 space-y-2 pr-1">
            {viewSkus.map((s, i) => (
              <div
                key={i}
                className="flex justify-between items-center bg-gray-50 dark:bg-gray-800 px-3 py-1.5 rounded-md text-xs border border-gray-200 dark:border-gray-700"
              >
                <span className="text-gray-700 dark:text-gray-200 truncate">
                  {skuLookup(s.sku_id)}
                </span>
                <span className="text-green-600 dark:text-green-400 font-semibold">
                  {s.completion_qty}
                </span>
              </div>
            ))}
          </div>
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
