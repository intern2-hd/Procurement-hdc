"use client";

import React, { useEffect, useState } from "react";
import {
  HeroPlannerService,
  HERO_CHANNELS,
} from "@/middleware/services/planner/heroPlannerService";
import { toast } from "sonner";
import { Loader2, PackageOpen, Link as LinkIcon, Plus, Save } from "lucide-react";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/sticky-table";

interface AllocationRow {
  channel_name: string;
  month: string;
  allocated_qty: number;
}

export default function HeroUnallocatedTab() {
  const [docs, setDocs] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedDocIndex, setSelectedDocIndex] = useState<number | null>(null);

  // allocations: sku -> array of AllocationRow
  const [allocations, setAllocations] = useState<Record<string, AllocationRow[]>>(
    {},
  );
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    fetchDocs();
  }, []);

  const fetchDocs = async () => {
    setIsLoading(true);
    try {
      const res = await HeroPlannerService.getUnallocated();
      // Filter out docs that have 0 unallocated across all items
      const activeDocs = (res || []).filter((d: any) =>
        d.items.some((i: any) => i.unallocated_qty > 0),
      );
      setDocs(activeDocs);
      if (activeDocs.length > 0 && selectedDocIndex === null) {
        setSelectedDocIndex(0);
      } else if (activeDocs.length === 0) {
        setSelectedDocIndex(null);
      }
    } catch {
      toast.error("Failed to load unallocated documents");
    } finally {
      setIsLoading(false);
    }
  };

  const handleAddAllocationRow = (sku: string) => {
    setAllocations((prev) => {
      const current = prev[sku] || [];
      return {
        ...prev,
        [sku]: [
          ...current,
          { channel_name: HERO_CHANNELS[0], month: "", allocated_qty: 0 },
        ],
      };
    });
  };

  const handleUpdateAllocationRow = (
    sku: string,
    index: number,
    field: keyof AllocationRow,
    value: any,
  ) => {
    setAllocations((prev) => {
      const current = [...(prev[sku] || [])];
      current[index] = { ...current[index], [field]: value };
      return { ...prev, [sku]: current };
    });
  };

  const handleRemoveAllocationRow = (sku: string, index: number) => {
    setAllocations((prev) => {
      const current = [...(prev[sku] || [])];
      current.splice(index, 1);
      return { ...prev, [sku]: current };
    });
  };

  const handleSaveAllocations = async (doc: any, sku: string, maxQty: number) => {
    const allocs = allocations[sku] || [];
    const totalAllocated = allocs.reduce(
      (sum, a) => sum + (Number(a.allocated_qty) || 0),
      0,
    );

    if (totalAllocated === 0) {
      toast.error("Please allocate some quantity before saving.");
      return;
    }

    if (totalAllocated > maxQty) {
      toast.error(`Cannot allocate more than unallocated balance (${maxQty}).`);
      return;
    }

    const validAllocs = allocs.filter(
      (a) => Number(a.allocated_qty) > 0 && a.month,
    );
    if (validAllocs.length === 0) {
      toast.error("Please select a month and specify a quantity > 0");
      return;
    }

    setIsSaving(true);
    try {
      const payload = validAllocs.map((a) => ({
        plan_id: doc.plan_id,
        document_type: doc.document_type,
        document_id: doc.document_id,
        sku: sku,
        channel_name: a.channel_name,
        month: a.month,
        allocated_qty: Number(a.allocated_qty),
      }));

      await HeroPlannerService.allocateStock(payload);
      toast.success("Stock allocated successfully");

      // Clear allocation UI for this sku
      setAllocations((prev) => {
        const next = { ...prev };
        delete next[sku];
        return next;
      });

      await fetchDocs();
    } catch {
      toast.error("Failed to allocate stock");
    } finally {
      setIsSaving(false);
    }
  };

  if (isLoading) {
    return (
      <div className="flex-1 flex items-center justify-center h-[400px]">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (docs.length === 0) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-12 text-center border-2 border-dashed rounded-lg bg-card/50 m-6">
        <PackageOpen className="h-12 w-12 text-muted-foreground/30 mb-4" />
        <h3 className="text-lg font-semibold">No Unallocated Stock</h3>
        <p className="text-sm text-muted-foreground mt-2 max-w-sm">
          There are no PRs or Tickets with unallocated inwarded quantities. Stock
          will appear here once linked documents receive GRN/QC.
        </p>
      </div>
    );
  }

  const selectedDoc = selectedDocIndex !== null ? docs[selectedDocIndex] : null;

  return (
    <div className="flex-1 flex overflow-hidden">
      {/* ── Left Sidebar: Document List ── */}
      <div className="w-80 border-r bg-muted/10 overflow-y-auto flex flex-col p-4 gap-3 shrink-0">
        <h3 className="font-semibold text-sm uppercase tracking-wider text-muted-foreground mb-1">
          Pending Inwards
        </h3>
        {docs.map((doc, idx) => (
          <button
            key={`${doc.document_type}-${doc.document_id}`}
            onClick={() => setSelectedDocIndex(idx)}
            className={`flex flex-col gap-1 p-3 rounded-lg border text-left transition-all ${
              selectedDocIndex === idx
                ? "bg-primary/10 border-primary ring-1 ring-primary shadow-sm"
                : "bg-card hover:bg-muted/50 border-border"
            }`}
          >
            <div className="flex items-center justify-between">
              <Badge
                variant="outline"
                className={
                  doc.document_type === "PR"
                    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                    : "bg-blue-50 text-blue-700 border-blue-200"
                }
              >
                {doc.document_type}-{doc.document_id}
              </Badge>
              <span className="text-xs font-semibold text-muted-foreground">
                Plan #{doc.plan_id}
              </span>
            </div>
            <span className="text-sm font-semibold truncate mt-1">
              {doc.plan_name || "Hero Plan"}
            </span>
            <span className="text-xs text-muted-foreground mt-1">
              {doc.items.filter((i: any) => i.unallocated_qty > 0).length} SKUs
              pending allocation
            </span>
          </button>
        ))}
      </div>

      {/* ── Right Side: Allocation Area ── */}
      <div className="flex-1 overflow-y-auto bg-background p-6">
        {selectedDoc ? (
          <div className="space-y-6 max-w-5xl">
            <div className="flex items-center gap-3">
              <PackageOpen className="h-6 w-6 text-primary" />
              <div>
                <h2 className="text-xl font-bold tracking-tight">
                  Allocate Stock for {selectedDoc.document_type}-
                  {selectedDoc.document_id}
                </h2>
                <p className="text-sm text-muted-foreground flex items-center gap-1.5 mt-1">
                  <LinkIcon className="h-3.5 w-3.5" />
                  Linked to{" "}
                  {selectedDoc.plan_name || `Plan #${selectedDoc.plan_id}`}
                </p>
              </div>
            </div>

            <div className="space-y-6">
              {selectedDoc.items
                .filter((i: any) => i.unallocated_qty > 0)
                .map((item: any) => {
                  const skuAllocs = allocations[item.sku] || [];
                  const totalAllocated = skuAllocs.reduce(
                    (sum, a) => sum + (Number(a.allocated_qty) || 0),
                    0,
                  );
                  const remaining = item.unallocated_qty - totalAllocated;

                  return (
                    <Card
                      key={item.sku}
                      className="overflow-hidden border-border/50 shadow-sm"
                    >
                      <CardHeader className="bg-muted/20 border-b py-3 px-5">
                        <div className="flex items-center justify-between">
                          <CardTitle className="text-base font-bold text-primary font-mono">
                            {item.sku}
                          </CardTitle>
                          <div className="flex gap-4 text-sm">
                            <div className="text-right">
                              <p className="text-muted-foreground text-[10px] uppercase font-semibold">
                                Inwarded
                              </p>
                              <p className="font-medium">{item.inwarded_qty}</p>
                            </div>
                            <div className="text-right">
                              <p className="text-muted-foreground text-[10px] uppercase font-semibold">
                                Unallocated
                              </p>
                              <p className="font-bold text-amber-600">
                                {item.unallocated_qty}
                              </p>
                            </div>
                          </div>
                        </div>
                      </CardHeader>
                      <CardContent className="p-0">
                        <Table>
                          <TableHeader>
                            <TableRow className="bg-muted/5 hover:bg-muted/5">
                              <TableHead className="w-[200px]">Channel</TableHead>
                              <TableHead className="w-[150px]">Month</TableHead>
                              <TableHead className="text-right w-[120px]">
                                Qty
                              </TableHead>
                              <TableHead className="w-[80px]"></TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {skuAllocs.map((alloc, idx) => (
                              <TableRow key={idx}>
                                <TableCell>
                                  <Select
                                    value={alloc.channel_name}
                                    onValueChange={(val) =>
                                      handleUpdateAllocationRow(
                                        item.sku,
                                        idx,
                                        "channel_name",
                                        val,
                                      )
                                    }
                                  >
                                    <SelectTrigger className="h-8 text-xs">
                                      <SelectValue placeholder="Select Channel" />
                                    </SelectTrigger>
                                    <SelectContent>
                                      {HERO_CHANNELS.map((ch) => (
                                        <SelectItem
                                          key={ch}
                                          value={ch}
                                          className="text-xs"
                                        >
                                          {ch}
                                        </SelectItem>
                                      ))}
                                    </SelectContent>
                                  </Select>
                                </TableCell>
                                <TableCell>
                                  <Input
                                    placeholder="YYYY-MM"
                                    className="h-8 text-xs"
                                    value={alloc.month}
                                    onChange={(e) =>
                                      handleUpdateAllocationRow(
                                        item.sku,
                                        idx,
                                        "month",
                                        e.target.value,
                                      )
                                    }
                                  />
                                </TableCell>
                                <TableCell className="text-right">
                                  <Input
                                    type="number"
                                    min={1}
                                    max={remaining + alloc.allocated_qty}
                                    className="h-8 text-xs text-right"
                                    value={alloc.allocated_qty || ""}
                                    onChange={(e) =>
                                      handleUpdateAllocationRow(
                                        item.sku,
                                        idx,
                                        "allocated_qty",
                                        e.target.value,
                                      )
                                    }
                                  />
                                </TableCell>
                                <TableCell className="text-right">
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    className="h-8 px-2 text-destructive hover:bg-destructive/10"
                                    onClick={() =>
                                      handleRemoveAllocationRow(item.sku, idx)
                                    }
                                  >
                                    Remove
                                  </Button>
                                </TableCell>
                              </TableRow>
                            ))}

                            <TableRow className="bg-muted/5 hover:bg-muted/5 border-t-2">
                              <TableCell colSpan={2}>
                                <Button
                                  variant="outline"
                                  size="sm"
                                  className="h-8 text-xs gap-1.5 border-dashed"
                                  onClick={() => handleAddAllocationRow(item.sku)}
                                >
                                  <Plus className="h-3 w-3" /> Add Allocation
                                </Button>
                              </TableCell>
                              <TableCell className="text-right">
                                <div className="flex flex-col items-end">
                                  <span
                                    className={`text-xs font-bold ${
                                      remaining < 0
                                        ? "text-destructive"
                                        : remaining === 0
                                          ? "text-emerald-600"
                                          : "text-amber-600"
                                    }`}
                                  >
                                    {remaining} left
                                  </span>
                                </div>
                              </TableCell>
                              <TableCell className="text-right">
                                <Button
                                  size="sm"
                                  className="h-8 text-xs gap-1.5"
                                  disabled={
                                    skuAllocs.length === 0 ||
                                    remaining < 0 ||
                                    isSaving
                                  }
                                  onClick={() =>
                                    handleSaveAllocations(
                                      selectedDoc,
                                      item.sku,
                                      item.unallocated_qty,
                                    )
                                  }
                                >
                                  {isSaving ? (
                                    <Loader2 className="h-3 w-3 animate-spin" />
                                  ) : (
                                    <Save className="h-3 w-3" />
                                  )}{" "}
                                  Save
                                </Button>
                              </TableCell>
                            </TableRow>
                          </TableBody>
                        </Table>
                      </CardContent>
                    </Card>
                  );
                })}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
