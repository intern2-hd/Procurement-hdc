"use client";

import React, { useState, useEffect } from "react";
import { Dialog, DialogContent, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { TransferServices } from "@/middleware/services/project-house/transferServices";
import { TransferDetails, TransferSkuDetails } from "@/middleware/models/project-house/Transfer";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { CachedImage } from "@/components/ui/cached-image";

interface TransferReceivingProps {
  open: boolean;
  onClose: () => void;
  transferId: number;
}

export default function TransferReceiving({ open, onClose, transferId }: TransferReceivingProps) {
  const [details, setDetails] = useState<TransferDetails | null>(null);
  const [skus, setSkus] = useState<TransferSkuDetails[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");

  useEffect(() => {
    if (open) fetchDetails();
  }, [open]);

  const fetchDetails = async () => {
    try {
      const data = await TransferServices.getTransferDetails(transferId);
      setDetails(data);
      // Default received_qty to 0 if not already received
      setSkus(data.skus.map((s: any) => ({
        ...s,
        received_qty: s.received_qty || 0
      })));
    } catch (e) {
      toast.error("Failed to load transfer details");
    }
  };

  const handleChange = (ttId: number, skuId: number, field: "received_qty" | "bin", value: string) => {
    setSkus(prev => prev.map(s => 
      s.transfer_ticket_id === ttId && s.sku_id === skuId
        ? { ...s, [field]: field === "received_qty" ? (value === "" ? 0 : Number(value)) : value } 
        : s
    ));
  };

  const handleReceive = async () => {
    // Validate BINs
    for (const item of skus) {
      if (item.received_qty > 0 && !item.bin) {
        toast.error(`BIN required for received SKU ${item.sku}`);
        return;
      }
    }

    try {
      setLoading(true);
      console.log("Submitting receive skus payload:", skus);
      await TransferServices.receiveTransfer(transferId, skus);
      toast.success("Transfer Received Successfully");
      onClose();
    } catch (e: any) {
      toast.error(e?.body?.data?.message || e?.body?.message || "Failed to receive transfer");
    } finally {
      setLoading(false);
    }
  };

  if (!details) return null;

  const isCompleted = details.status === "Completed";
  
  // Filter SKUs
  const filteredSkus = skus.filter(
    (s) =>
      (s.sku || "").toLowerCase().includes(searchTerm.toLowerCase()) ||
      (s.product_name || "").toLowerCase().includes(searchTerm.toLowerCase())
  );

  // Group SKUs by Ticket
  const groupedSkus = filteredSkus.reduce((acc, curr) => {
    if (!acc[curr.ticket_id]) acc[curr.ticket_id] = [];
    acc[curr.ticket_id].push(curr);
    return acc;
  }, {} as Record<number, TransferSkuDetails[]>);

  // Sort each ticket's SKUs: sent_qty > 0 first, then by bin alphabetically
  Object.keys(groupedSkus).forEach((key) => {
    groupedSkus[Number(key)].sort((a, b) => {
      const sentA = (a.sent_qty || 0) > 0 ? 1 : 0;
      const sentB = (b.sent_qty || 0) > 0 ? 1 : 0;
      
      if (sentB !== sentA) {
        return sentB - sentA;
      }
      
      const binA = a.bin || "";
      const binB = b.bin || "";
      return binA.localeCompare(binB);
    });
  });

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="sm:max-w-[900px] bg-white dark:bg-gray-900 border border-gray-700 shadow-2xl rounded-2xl p-6">
        <div className="flex justify-between items-center mb-4">
          <DialogTitle className="text-2xl font-semibold text-purple-600">
            Receive Transfer #{transferId} 
            <span className="ml-3 text-sm px-2 py-1 bg-purple-100 text-purple-800 rounded-md">
              {details.status}
            </span>
          </DialogTitle>
          <Input 
            placeholder="Search SKUs..." 
            value={searchTerm} 
            onChange={(e) => setSearchTerm(e.target.value)} 
            className="max-w-[250px]"
          />
        </div>

        <div className="grid grid-cols-12 gap-4 text-xs font-bold text-gray-500 uppercase tracking-wider border-b pb-3 mb-2 px-2">
          <div className="col-span-3">SKU / UOM</div>
          <div className="col-span-1 text-center">Assigned</div>
          <div className="col-span-2 text-center">Qty Completed</div>
          <div className="col-span-2 text-center">Qty Sent</div>
          <div className="col-span-2 text-center">Qty Received</div>
          <div className="col-span-2 text-center">BIN</div>
        </div>

        <ScrollArea className="h-[400px] pr-2">
          {Object.entries(groupedSkus).map(([ticketId, ticketSkus]) => (
            <div key={ticketId} className="mb-6 border border-gray-200 rounded-lg overflow-hidden">
              <div className="bg-gray-100 p-2 pl-4">
                <span className="font-bold text-gray-700">
                  Ticket #{ticketId} {details?.ticket_names?.[ticketId] ? `- ${details.ticket_names[ticketId]}` : ""}
                </span>
              </div>
              <div className="p-2">
                {ticketSkus.map((item) => (
                  <div key={`${item.transfer_ticket_id}-${item.sku_id}`} className="grid grid-cols-12 gap-4 items-center mb-3 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-lg p-2 shadow-sm">
                    {/* SKU Info */}
                    <div className="col-span-3 flex items-center gap-3">
                      {item.image_url ? (
                        <CachedImage src={item.image_url} alt="sku" className="h-10 w-10 rounded object-cover border" skeletonClassName="h-10 w-10 rounded" />
                      ) : (
                        <div className="h-10 w-10 rounded bg-gray-100 flex items-center justify-center text-xs text-gray-400">Img</div>
                      )}
                      <div>
                        <p className="text-sm font-bold text-gray-800 dark:text-gray-200">{item.sku}</p>
                        <p className="text-xs font-medium text-gray-500 dark:text-gray-400 truncate w-32">({item.uom})</p>
                      </div>
                    </div>
                    
                    {/* Assigned */}
                    <div className="col-span-1 flex justify-center">
                      <div className="bg-gray-100 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-300 font-semibold px-2 py-1.5 rounded w-full text-center text-sm">
                        {(item as any).assigned_qty || 0}
                      </div>
                    </div>

                    {/* Qty Completed */}
                    <div className="col-span-2 flex justify-center">
                      <div className="bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-500 dark:text-gray-400 font-medium px-2 py-1.5 rounded w-full text-center text-sm">
                        {item.completion_qty || 0}
                      </div>
                    </div>

                    {/* Qty Sent */}
                    <div className="col-span-2 flex justify-center">
                      <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-800 dark:text-gray-200 font-medium px-2 py-1.5 rounded w-full text-center text-sm">
                        {item.sent_qty || 0}
                      </div>
                    </div>

                    {/* Qty Received */}
                    <div className="col-span-2">
                      <Input
                        type="number"
                        min={0}
                        disabled={isCompleted || loading}
                        value={item.received_qty || 0}
                        onChange={(e) => handleChange(item.transfer_ticket_id, item.sku_id, "received_qty", e.target.value)}
                        className="text-center font-bold text-gray-800 dark:text-gray-200 bg-white dark:bg-gray-900 border-gray-300 dark:border-gray-700 shadow-sm focus-visible:ring-indigo-500"
                      />
                    </div>

                    {/* BIN */}
                    <div className="col-span-2">
                      <Input
                        disabled={isCompleted || loading}
                        value={item.bin ?? ""}
                        placeholder={item.received_qty > 0 ? "BIN Required" : "BIN"}
                        onChange={(e) => handleChange(item.transfer_ticket_id, item.sku_id, "bin", e.target.value.toUpperCase())}
                        className={cn(
                          "text-center uppercase text-sm font-medium",
                          item.received_qty > 0 && !item.bin && !isCompleted 
                            ? "border-red-400 bg-red-50 text-red-900 focus-visible:ring-red-500" 
                            : "bg-white dark:bg-gray-900 border-gray-300 dark:border-gray-700"
                        )}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
          {skus.length === 0 && (
            <p className="text-center text-gray-500 py-4">No SKUs found.</p>
          )}
        </ScrollArea>

        <DialogFooter className="pt-4 gap-3">
          <Button variant="secondary" onClick={onClose}>Close</Button>
          {!isCompleted && skus.length > 0 && (
            <Button onClick={handleReceive} disabled={loading} className="bg-purple-600 text-white hover:bg-purple-700">
              Complete Receiving
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
