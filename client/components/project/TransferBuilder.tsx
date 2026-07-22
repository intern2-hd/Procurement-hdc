"use client";

import React, { useState, useEffect } from "react";
import { Dialog, DialogContent, DialogTitle, DialogFooter, DialogHeader, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Input } from "@/components/ui/input";
import { Combobox } from "@/components/ui/combobox";
import { TransferServices } from "@/middleware/services/project-house/transferServices";
import { TransferDetails, TransferSkuDetails } from "@/middleware/models/project-house/Transfer";
import { toast } from "sonner";
import { CachedImage } from "@/components/ui/cached-image";

interface TransferBuilderProps {
  open: boolean;
  onClose: () => void;
  transferId: number;
}

export default function TransferBuilder({ open, onClose, transferId }: TransferBuilderProps) {
  const [details, setDetails] = useState<TransferDetails | null>(null);
  const [skus, setSkus] = useState<TransferSkuDetails[]>([]);
  const [ticketsFinal, setTicketsFinal] = useState<Record<string, boolean>>({});
  
  const [availableTickets, setAvailableTickets] = useState<{id: number, project_name: string}[]>([]);
  const [selectedTicketId, setSelectedTicketId] = useState<string>("");
  const [loading, setLoading] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");

  useEffect(() => {
    if (open) {
      fetchDetails();
      fetchAvailableTickets();
    }
  }, [open]);

  const fetchAvailableTickets = async () => {
    try {
      const res = await TransferServices.getAvailableTickets();
      setAvailableTickets(res);
    } catch (e) {
      toast.error("Failed to fetch available tickets");
    }
  };

  const fetchDetails = async () => {
    try {
      const data = await TransferServices.getTransferDetails(transferId);
      setDetails(data);
      setSkus(data.skus.map((s: any) => ({ ...s })));
      setTicketsFinal(data.tickets_final || {});
    } catch (e) {
      toast.error("Failed to load transfer details");
    }
  };

  const handleAddTicket = async () => {
    if (!selectedTicketId) return;
    try {
      setLoading(true);
      await TransferServices.addTickets(transferId, [parseInt(selectedTicketId)]);
      toast.success("Ticket added");
      setSelectedTicketId("");
      await fetchDetails();
    } catch (e: any) {
      toast.error(e?.body?.message || "Failed to add ticket");
    } finally {
      setLoading(false);
    }
  };

  const handleRemoveTicket = async (ticketId: number) => {
    if (!confirm(`Are you sure you want to remove Ticket #${ticketId} from this transfer?`)) return;
    try {
      setLoading(true);
      await TransferServices.removeTicket(transferId, ticketId);
      toast.success("Ticket removed");
      await fetchDetails();
    } catch (e: any) {
      toast.error(e?.body?.data?.message || e?.body?.message || "Failed to remove ticket");
    } finally {
      setLoading(false);
    }
  };

  const handleQtyChange = (ttId: number, skuId: number, value: string) => {
    setSkus(prev => prev.map(s => 
      s.transfer_ticket_id === ttId && s.sku_id === skuId ? { ...s, sent_qty: value === "" ? 0 : Number(value) } : s
    ));
  };

  const handleFinalChange = (ticketId: number, value: boolean) => {
    setTicketsFinal(prev => ({
      ...prev,
      [String(ticketId)]: value
    }));
  };

  const handleSaveDraft = async () => {
    try {
      setLoading(true);
      await TransferServices.saveDraft(transferId, skus, ticketsFinal);
      toast.success("Draft saved");
      onClose();
    } catch (e) {
      toast.error("Failed to save draft");
    } finally {
      setLoading(false);
    }
  };

  const handleSend = async () => {
    const totalSent = skus.reduce((acc, curr) => acc + curr.sent_qty, 0);
    if (totalSent === 0) {
      toast.error("Enter sent quantity for at least one SKU.");
      return;
    }

    try {
      setLoading(true);
      await TransferServices.sendTransfer(transferId, skus, ticketsFinal);
      toast.success("Transfer Dispatched Successfully");
      onClose();
    } catch (e: any) {
      toast.error(e?.body?.data?.message || e?.body?.message || "Failed to dispatch");
    } finally {
      setLoading(false);
    }
  };

  if (!details) return null;

  const isSent = details.status !== "Draft";
  
  // Filter SKUs
  const filteredSkus = skus.filter(
    (s) =>
      (s.sku || "").toLowerCase().includes(searchTerm.toLowerCase()) ||
      (s.product_name || "").toLowerCase().includes(searchTerm.toLowerCase())
  );

  // Group SKUs by Ticket
  const groupedSkus = (details?.ticket_ids || []).reduce((acc, ticketId) => {
    acc[ticketId] = [];
    return acc;
  }, {} as Record<number, TransferSkuDetails[]>);

  filteredSkus.forEach((curr) => {
    if (groupedSkus[curr.ticket_id]) {
      groupedSkus[curr.ticket_id].push(curr);
    } else {
      groupedSkus[curr.ticket_id] = [curr];
    }
  });

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="sm:max-w-[900px] bg-white dark:bg-gray-900 border border-gray-700 shadow-2xl rounded-2xl p-6">
        <div className="flex justify-between items-center mb-4">
          <DialogTitle className="text-2xl font-semibold">
            Transfer Builder #{transferId} 
            <span className="ml-3 text-sm px-2 py-1 bg-gray-200 dark:bg-gray-700 rounded-md">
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

        {!isSent && (
          <div className="flex items-center gap-3 mb-6 bg-gray-50 dark:bg-gray-800 p-4 rounded-xl border border-gray-200 dark:border-gray-700">
            <Combobox
              options={availableTickets.map(t => ({ value: String(t.id), label: `#${t.id} - ${t.project_name}` }))}
              value={selectedTicketId}
              onChange={(val) => setSelectedTicketId(val)}
              placeholder="Search by Ticket ID or Name..."
              searchPlaceholder="Search tickets..."
              emptyMessage="No matching tickets found."
              className="flex-1 bg-white dark:bg-gray-800"
            />
            <Button onClick={handleAddTicket} disabled={loading || !selectedTicketId} variant="secondary">Add Ticket</Button>
          </div>
        )}

        <div className="grid grid-cols-12 gap-4 text-sm font-semibold text-gray-500 border-b pb-3 mb-2">
          <div className="col-span-4">SKU / UOM</div>
          <div className="col-span-3 text-center">Assigned Qty (Ticket)</div>
          <div className="col-span-2 text-center">Qty Completed</div>
          <div className="col-span-3 text-center">Sent Qty (Transfer)</div>
        </div>

        <ScrollArea className="h-[350px] pr-2">
          {Object.entries(groupedSkus).map(([ticketId, ticketSkus]) => (
            <div key={ticketId} className="mb-6 border border-gray-200 rounded-lg overflow-hidden">
              <div className="bg-gray-100 p-3 flex justify-between items-center">
                <span className="font-bold">Ticket #{ticketId}</span>
                <div className="flex items-center gap-4">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium">Final Dispatch?</span>
                    <select
                      disabled={isSent || loading}
                      value={String(ticketsFinal[ticketId] || false)}
                      onChange={(e) => handleFinalChange(Number(ticketId), e.target.value === "true")}
                      className="h-8 pl-2 pr-6 text-sm rounded-md border bg-white"
                    >
                      <option value="false">No (More to send)</option>
                      <option value="true">Yes (Final)</option>
                    </select>
                  </div>
                  {!isSent && (
                    <Button 
                      variant="destructive" 
                      size="sm" 
                      className="h-8"
                      disabled={loading}
                      onClick={() => handleRemoveTicket(Number(ticketId))}
                    >
                      Remove
                    </Button>
                  )}
                </div>
              </div>
              <div className="p-2">
                {ticketSkus.map((item) => (
                  <div key={`${item.transfer_ticket_id}-${item.sku_id}`} className="grid grid-cols-12 gap-4 items-center mb-3 border-b pb-2 last:border-0 last:mb-0 last:pb-0">
                    <div className="col-span-4 flex items-center gap-3">
                      {item.image_url ? (
                        <CachedImage src={item.image_url} alt="sku" className="h-10 w-10 rounded object-cover border" skeletonClassName="h-10 w-10 rounded" />
                      ) : (
                        <div className="h-10 w-10 rounded bg-gray-100 dark:bg-gray-800 flex items-center justify-center text-xs text-gray-400">No Img</div>
                      )}
                      <div>
                        <p className="text-sm font-medium">{item.sku}</p>
                        <p className="text-xs text-gray-500">{item.product_name}</p>
                      </div>
                    </div>
                    <div className="col-span-3 text-center">{item.assigned_qty} {item.uom}</div>
                    <div className="col-span-2 text-center text-green-600 font-semibold">{item.completion_qty || 0}</div>
                    <div className="col-span-3">
                      <Input
                        type="number"
                        min={0}
                        disabled={isSent || loading}
                        value={item.sent_qty || 0}
                        onChange={(e) => handleQtyChange(item.transfer_ticket_id, item.sku_id, e.target.value)}
                        className="text-center font-semibold"
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
          {skus.length === 0 && (
            <p className="text-center text-gray-500 py-4">No SKUs added to this transfer yet.</p>
          )}
        </ScrollArea>

        <DialogFooter className="pt-4 gap-3">
          <Button variant="secondary" onClick={onClose}>Close</Button>
          {!isSent && skus.length > 0 && (
            <>
              <Button variant="outline" onClick={handleSaveDraft} disabled={loading}>Save Draft</Button>
              <Button onClick={handleSend} disabled={loading} className="bg-blue-600 text-white hover:bg-blue-700">Send Transfer</Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
