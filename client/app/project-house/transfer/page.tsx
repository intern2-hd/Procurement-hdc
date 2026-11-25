"use client";

import React, { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { TransferServices } from "@/middleware/services/project-house/transferServices";
import { Transfer } from "@/middleware/models/project-house/Transfer";
import { toast } from "sonner";
import { formatDateGlobal } from "@/components/ui/GlobalDateFormat";
import TransferBuilder from "@/components/project/TransferBuilder";
import TransferReceiving from "@/components/project/TransferReceiving";
import { Skeleton } from "@/components/ui/skeleton";
import useStore from "@/stores/authStore";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Trash2 } from "lucide-react";

export default function TransfersPage() {
  const [transfers, setTransfers] = useState<Transfer[]>([]);
  const [loading, setLoading] = useState(true);
  
  const [selectedTransfer, setSelectedTransfer] = useState<number | null>(null);
  const [showBuilder, setShowBuilder] = useState(false);
  const [showReceiving, setShowReceiving] = useState(false);
  
  const [activeTab, setActiveTab] = useState("active");

  const { user } = useStore();
  // Simplified check, normally depends on roles or department
  const isProduction = (user as any)?.department === "Production" || user?.role === 7;
  const isWarehouse = (user as any)?.department === "Warehouse" || user?.role === 7;

  useEffect(() => {
    fetchTransfers(activeTab);
  }, [activeTab]);

  const fetchTransfers = async (tab: string) => {
    try {
      setLoading(true);
      const res = await TransferServices.listTransfers(tab === "active" ? "Active" : "Completed");
      console.log(res);
      setTransfers(res);
    } catch (e: any) {
      toast.error("Failed to fetch transfers");
    } finally {
      setLoading(false);
    }
  };

  const handleCreateTransfer = async () => {
    try {
      const res = await TransferServices.createTransfer();
      setSelectedTransfer(res.transfer_id);
      setShowBuilder(true);
    } catch (e: any) {
      toast.error("Failed to create transfer");
    }
  };

  const handleOpenTransfer = (transfer: Transfer) => {
    setSelectedTransfer(transfer.id);
    if (transfer.status === "Draft") {
      setShowBuilder(true);
    } else if (transfer.status === "Sent" || transfer.status === "Completed") {
      // If production is viewing a sent/completed transfer, maybe just view it in builder or receiving.
      // Let's use Receiving component as a read-only viewer if they are Production, or active if Warehouse.
      setShowReceiving(true);
    }
  };

  const handleCloseDialogs = () => {
    setShowBuilder(false);
    setShowReceiving(false);
    setSelectedTransfer(null);
    fetchTransfers(activeTab);
  };

  const handleDeleteTransfer = async (transferId: number) => {
    if (!confirm("Are you sure you want to delete this Draft transfer?")) return;
    try {
      await TransferServices.deleteTransfer(transferId);
      toast.success("Transfer deleted successfully");
      fetchTransfers(activeTab);
    } catch (e: any) {
      toast.error("Failed to delete transfer");
    }
  };

  const renderTable = (data: Transfer[]) => (
    <div className="bg-white dark:bg-gray-800 rounded-lg shadow border border-gray-200 dark:border-gray-700">
      <table className="w-full text-left text-sm text-gray-500 dark:text-gray-400">
        <thead className="bg-gray-50 dark:bg-gray-700/50 text-gray-700 dark:text-gray-300">
          <tr>
            <th className="px-4 py-3 font-semibold">ID</th>
            <th className="px-4 py-3 font-semibold">Status</th>
            <th className="px-4 py-3 font-semibold">Tickets</th>
            <th className="px-4 py-3 font-semibold">Vinculum Batch</th>
            <th className="px-4 py-3 font-semibold">Created By</th>
            <th className="px-4 py-3 font-semibold">Created At</th>
            <th className="px-4 py-3 font-semibold text-right">Actions</th>
          </tr>
        </thead>
        <tbody>
          {data.map((t) => (
            <tr key={t.id} className="border-t border-gray-200 dark:border-gray-700">
              <td className="px-4 py-3 font-medium">#{t.id}</td>
              <td className="px-4 py-3">
                <span
                  className={`px-2 py-1 rounded-full text-xs font-semibold ${
                    t.status === "Draft"
                      ? "bg-gray-100 text-gray-700"
                      : t.status === "Sent"
                      ? "bg-blue-100 text-blue-700"
                      : "bg-green-100 text-green-700"
                  }`}
                >
                  {t.status}
                </span>
              </td>
              <td className="px-4 py-3">
                {t.ticket_count} ticket(s) ({t.ticket_ids.join(", ")})
              </td>
              <td className="px-4 py-3">
                {t.vinculum_batch_id ? (
                  <span className="font-mono text-xs px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300 font-semibold">
                    {t.vinculum_batch_id}
                  </span>
                ) : (
                  <span className="text-xs text-gray-400 italic">None</span>
                )}
              </td>
              <td className="px-4 py-3">{t.created_by_name}</td>
              <td className="px-4 py-3">{formatDateGlobal(t.created_at)}</td>
              <td className="px-4 py-3 text-right">
                <div className="flex justify-end items-center gap-2">
                  <Button variant="outline" size="sm" onClick={() => handleOpenTransfer(t)}>
                    {t.status === "Draft" ? "Edit" : "View / Receive"}
                  </Button>
                  {t.status === "Draft" && (
                    <Button variant="destructive" size="sm" onClick={() => handleDeleteTransfer(t.id)}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  )}
                </div>
              </td>
            </tr>
          ))}
          {data.length === 0 && (
            <tr>
              <td colSpan={7} className="text-center py-6">
                No transfers found.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );

  return (
    <div className="p-6">
      <div className="flex justify-between items-center mb-6">
        <h1 className="text-2xl font-bold">Transfer Module (Production to Warehouse)</h1>
        <Button onClick={handleCreateTransfer} className="bg-primary text-white">
          + New Transfer
        </Button>
      </div>

      {loading ? (
        <div className="bg-white dark:bg-gray-800 rounded-lg shadow border border-gray-200 dark:border-gray-700">
          <table className="w-full text-left text-sm text-gray-500 dark:text-gray-400">
            <thead className="bg-gray-50 dark:bg-gray-700/50">
              <tr>
                <th className="px-4 py-3"><Skeleton className="h-4 w-12" /></th>
                <th className="px-4 py-3"><Skeleton className="h-4 w-16" /></th>
                <th className="px-4 py-3"><Skeleton className="h-4 w-32" /></th>
                <th className="px-4 py-3"><Skeleton className="h-4 w-24" /></th>
                <th className="px-4 py-3"><Skeleton className="h-4 w-24" /></th>
                <th className="px-4 py-3"><Skeleton className="h-4 w-24" /></th>
                <th className="px-4 py-3 text-right"><Skeleton className="h-4 w-20 ml-auto" /></th>
              </tr>
            </thead>
            <tbody>
              {[...Array(5)].map((_, i) => (
                <tr key={i} className="border-t border-gray-200 dark:border-gray-700">
                  <td className="px-4 py-3"><Skeleton className="h-4 w-10" /></td>
                  <td className="px-4 py-3"><Skeleton className="h-6 w-16 rounded-full" /></td>
                  <td className="px-4 py-3"><Skeleton className="h-4 w-40" /></td>
                  <td className="px-4 py-3"><Skeleton className="h-4 w-20" /></td>
                  <td className="px-4 py-3"><Skeleton className="h-4 w-20" /></td>
                  <td className="px-4 py-3"><Skeleton className="h-4 w-24" /></td>
                  <td className="px-4 py-3 text-right"><Skeleton className="h-8 w-24 ml-auto" /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
          <TabsList className="mb-4">
            <TabsTrigger value="active">Active</TabsTrigger>
            <TabsTrigger value="completed">Completed</TabsTrigger>
          </TabsList>
          <TabsContent value="active">{renderTable(transfers)}</TabsContent>
          <TabsContent value="completed">{renderTable(transfers)}</TabsContent>
        </Tabs>
      )}

      {showBuilder && selectedTransfer && (
        <TransferBuilder 
          open={showBuilder} 
          onClose={handleCloseDialogs} 
          transferId={selectedTransfer} 
        />
      )}

      {showReceiving && selectedTransfer && (
        <TransferReceiving 
          open={showReceiving} 
          onClose={handleCloseDialogs} 
          transferId={selectedTransfer} 
        />
      )}
    </div>
  );
}
