"use client";

import React, { useState } from "react";
import { 
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow 
} from "@/components/ui/table";
import { Checkbox } from "@/components/ui/checkbox";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { 
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue 
} from "@/components/ui/select";
import { 
  Dialog, DialogContent, DialogHeader, DialogTitle 
} from "@/components/ui/dialog"; // Ensure you have this component
import { ImageIcon, UserPlus, ClipboardCheck, Box, Info, Maximize2, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { motion, AnimatePresence } from "framer-motion";

interface TaskAllocationProps {
  ticketId: number;
  items?: any[];
  availableUsers?: any[];
}

export default function TaskAllocation({ 
  ticketId, 
  items = [], 
  availableUsers = [] 
}: TaskAllocationProps) {
  const [selectedSkuIds, setSelectedSkuIds] = useState<number[]>([]);
  const [skuRemarks, setSkuRemarks] = useState<Record<number, string>>({});
  const [workerId, setWorkerId] = useState<string>("");
  
  // Modern Image Viewer State
  const [activeImage, setActiveImage] = useState<string | null>(null);

  const toggleSelect = (id: number) => {
    setSelectedSkuIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleRemarkChange = (id: number, val: string) => {
    setSkuRemarks(prev => ({ ...prev, [id]: val }));
  };

  const handleAllocate = () => {
    const payload = {
      ticket_id: ticketId,
      worker_id: workerId,
      tasks: selectedSkuIds.map(id => ({
        sku_id: id,
        remarks: skuRemarks[id] || ""
      }))
    };
    console.log("Submitting Allocation Payload:", payload);
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
        
        {/* 📦 SKU SELECTION TABLE */}
        <Card className="lg:col-span-3 border-none shadow-sm overflow-hidden bg-white">
          <CardHeader className="border-b py-4 px-6 bg-slate-50/50">
            <div className="flex justify-between items-center">
              <CardTitle className="text-md font-bold flex items-center gap-2">
                <Box className="text-blue-600" size={18} />
                Raw Materials & SKUs
              </CardTitle>
              <Badge variant="secondary" className="bg-blue-100 text-blue-700">
                {selectedSkuIds.length} of {items?.length || 0} Items Selected
              </Badge>
            </div>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader className="bg-slate-50">
                <TableRow>
                  <TableHead className="w-[50px] pl-6">
                    <Checkbox 
                      checked={items.length > 0 && selectedSkuIds.length === items.length}
                      onCheckedChange={() => {
                        if (selectedSkuIds.length === items.length) setSelectedSkuIds([]);
                        else setSelectedSkuIds(items.map(s => s.id));
                      }}
                    />
                  </TableHead>
                  <TableHead>Preview</TableHead>
                  <TableHead>SKU & Product</TableHead>
                  <TableHead>Quantity</TableHead>
                  <TableHead className="w-[280px]">Specific Remarks</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.length > 0 ? (
                  items.map((item) => (
                    <TableRow 
                      key={item.id} 
                      className={`${selectedSkuIds.includes(item.id) ? "bg-blue-50/40" : "hover:bg-slate-50/50"} transition-colors`}
                    >
                      <TableCell className="pl-6">
                        <Checkbox 
                          checked={selectedSkuIds.includes(item.id)}
                          onCheckedChange={() => toggleSelect(item.id)}
                        />
                      </TableCell>
                      <TableCell>
                        {/* Modern Clickable Thumbnail */}
                        <div 
                          className="group relative h-14 w-14 rounded-xl border bg-white flex items-center justify-center overflow-hidden shadow-sm cursor-zoom-in active:scale-95 transition-all"
                          onClick={() => item.image_url && setActiveImage(item.image_url)}
                        >
                          {item.image_url ? (
                            <>
                              <img src={item.image_url} alt={item.sku_code} className="object-cover h-full w-full" />
                              <div className="absolute inset-0 bg-black/20 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                                <Maximize2 size={16} className="text-white" />
                              </div>
                            </>
                          ) : (
                            <ImageIcon className="text-slate-300" size={20} />
                          )}
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-col">
                          <span className="font-bold text-sm text-slate-900">{item.sku_code}</span>
                          <span className="text-[11px] text-slate-500 line-clamp-1 max-w-[200px]">
                            {item.product_name || "No description"}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-1.5">
                          <span className="font-bold text-slate-700">{item.qty}</span>
                          <span className="text-[10px] font-medium text-slate-400 uppercase">
                            {item.uom || "Units"}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell className="pr-6">
                        <Input 
                          placeholder="Note for this SKU..." 
                          className="h-9 text-xs bg-white border-slate-200 focus:border-blue-400"
                          value={skuRemarks[item.id] || ""}
                          onChange={(e) => handleRemarkChange(item.id, e.target.value)}
                        />
                      </TableCell>
                    </TableRow>
                  ))
                ) : (
                  <TableRow>
                    <TableCell colSpan={5} className="h-40 text-center text-slate-400">
                       No SKU data found for this ticket.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        {/* 👤 WORKER ASSIGNMENT PANEL */}
        <div className="lg:col-span-1">
          <Card className="sticky top-6 border-none shadow-lg bg-white overflow-hidden">
            <div className="h-1.5 bg-blue-600 w-full" />
            <CardHeader className="pb-4">
              <CardTitle className="text-sm font-bold flex items-center gap-2 text-slate-800">
                <UserPlus size={18} className="text-blue-600" /> 
                Assign To Worker
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="space-y-3">
                <label className="text-[10px] font-black uppercase text-slate-400 tracking-widest">
                  Select Production Staff
                </label>
                <Select onValueChange={setWorkerId} value={workerId}>
                  <SelectTrigger className="w-full border-slate-200 h-11">
                    <SelectValue placeholder="Search worker..." />
                  </SelectTrigger>
                  <SelectContent>
                    {availableUsers.map((user: any) => (
                      <SelectItem key={user.id} value={user.id.toString()}>
                        {user.full_name || user.username}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="pt-4 border-t border-slate-100">
                <Button 
                  className="w-full bg-blue-600 hover:bg-blue-700 h-12 shadow-md shadow-blue-100 transition-all active:scale-[0.98]"
                  disabled={selectedSkuIds.length === 0 || !workerId}
                  onClick={handleAllocate}
                >
                  <ClipboardCheck className="mr-2" size={19} />
                  Confirm Allocation
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* ✨ MODERN IMAGE VIEWER DIALOG ✨ */}
      <Dialog open={!!activeImage} onOpenChange={() => setActiveImage(null)}>
        <DialogContent className="max-w-3xl border-none bg-transparent shadow-none flex items-center justify-center p-0">
          <AnimatePresence>
            {activeImage && (
              <motion.div 
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.9 }}
                className="relative bg-white rounded-3xl overflow-hidden shadow-2xl"
              >
                <Button 
                  variant="ghost" 
                  size="icon" 
                  className="absolute top-4 right-4 bg-white/80 backdrop-blur hover:bg-white rounded-full z-10"
                  onClick={() => setActiveImage(null)}
                >
                  <X size={20} />
                </Button>
                <img 
                  src={activeImage} 
                  alt="Viewer" 
                  className="max-h-[80vh] w-auto object-contain pointer-events-none"
                />
                <div className="p-4 bg-white border-t flex justify-between items-center">
                   <p className="text-xs text-slate-500 font-medium tracking-wide">Image Preview</p>
                   <Badge className="bg-blue-50 text-blue-600 border-none">Raw Material</Badge>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </DialogContent>
      </Dialog>
    </div>
  );
}