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

interface TransferReceivingProps {
  open: boolean;
  onClose: () => void;
  transferId: number;
}

export default function TransferReceiving({ open, onClose, transferId }: TransferReceivingProps) {
  const [details, setDetails] = useState<TransferDetails | null>(null);
  const [skus, setSkus] = useState<TransferSkuDetails[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (open) fetchDetails();
  }, [open]);

  const fetchDetails = async () => {
    try {
      const data = await TransferServices.getTransferDetails(transferId);
      setDetails(data);
      // Pre-fill received_qty with sent_qty by default if it's not completed
      setSkus(data.skus.map((s: any) => ({
        ...s,
        received_qty: data.status === "Sent" ? (s.sent_qty || 0) : (s.received_qty || 0)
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
  
  // Group SKUs by Ticket
  const groupedSkus = skus.reduce((acc, curr) => {
    if (!acc[curr.ticket_id]) acc[curr.ticket_id] = [];
    acc[curr.ticket_id].push(curr);
    return acc;
  }, {} as Record<number, TransferSkuDetails[]>);

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="sm:max-w-[900px] bg-white dark:bg-gray-900 border border-gray-700 shadow-2xl rounded-2xl p-6">
        <DialogTitle className="text-2xl font-semibold mb-4 text-purple-600">
          Receive Transfer #{transferId} 
          <span className="ml-3 text-sm px-2 py-1 bg-purple-100 text-purple-800 rounded-md">
            {details.status}
          </span>
        </DialogTitle>

        <div className="grid grid-cols-12 gap-4 text-sm font-semibold text-gray-500 border-b pb-3 mb-2">
          <div className="col-span-4">SKU / UOM</div>
          <div className="col-span-2 text-center">Sent Qty</div>
          <div className="col-span-2 text-center">Qty Completed</div>
          <div className="col-span-2 text-center">Received Qty</div>
          <div className="col-span-2 text-center">BIN</div>
        </div>

        <ScrollArea className="h-[400px] pr-2">
          {Object.entries(groupedSkus).map(([ticketId, ticketSkus]) => (
            <div key={ticketId} className="mb-6 border border-gray-200 rounded-lg overflow-hidden">
              <div className="bg-gray-100 p-2 pl-4">
                <span className="font-bold text-gray-700">Ticket #{ticketId}</span>
              </div>
              <div className="p-2">
                {ticketSkus.map((item) => (
                  <div key={`${item.transfer_ticket_id}-${item.sku_id}`} className="grid grid-cols-12 gap-4 items-center mb-3 border-b pb-2 last:border-0 last:mb-0 last:pb-0">
                    <div className="col-span-4 flex items-center gap-2">
                      {item.image_url ? (
                        <img src={item.image_url} alt="sku" className="h-10 w-10 rounded object-cover border" />
                      ) : (
                        <div className="h-10 w-10 rounded bg-gray-100 dark:bg-gray-800 flex items-center justify-center text-xs text-gray-400">No Img</div>
                      )}
                      <div>
                        <p className="text-xs font-medium">{item.sku}</p>
                        <p className="text-[10px] text-gray-500 truncate w-24">{item.product_name}</p>
                      </div>
                    </div>
                    <div className="col-span-2 text-center font-bold text-gray-700">
                      {item.sent_qty} {item.uom}
                    </div>
                    <div className="col-span-2 text-center text-green-600 font-semibold">
                      {item.completion_qty || 0}
                    </div>
                    <div className="col-span-2">
                      <Input
                        type="number"
                        min={0}
                        disabled={isCompleted || loading}
                        value={item.received_qty || 0}
                        onChange={(e) => handleChange(item.transfer_ticket_id, item.sku_id, "received_qty", e.target.value)}
                        className="text-center font-semibold border-purple-200 focus-visible:ring-purple-500"
                      />
                    </div>
                    <div className="col-span-2">
                      <Input
                        disabled={isCompleted || loading}
                        value={item.bin ?? ""}
                        placeholder={item.received_qty > 0 ? "BIN Required" : "BIN"}
                        onChange={(e) => handleChange(item.transfer_ticket_id, item.sku_id, "bin", e.target.value.toUpperCase())}
                        className={cn(
                          "text-center uppercase text-sm",
                          item.received_qty > 0 && !item.bin && !isCompleted && "border-red-400 bg-red-50"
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
