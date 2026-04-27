"use client";

import React, { useState, useEffect } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/sticky-table";
import { Square, CheckSquare, ArrowRight } from "lucide-react";
import { formatDateGlobal } from "@/components/ui/GlobalDateFormat";

export interface PaymentUploadConfirmData {
  status: "needs_confirmation";
  new_entries: any[];
  exact_matches: number;
  conflicts: {
    file_data: any;
    db_data: {
      id: number;
      date: string;
      due_date: string;
      amount: number;
      status: string;
    };
  }[];
}

interface PaymentUploadConfirmDialogProps {
  open: boolean;
  setOpen: (open: boolean) => void;
  data: PaymentUploadConfirmData | null;
  onConfirm: (payload: { new_entries: any[]; updates: any[] }) => Promise<void>;
  isLoading: boolean;
}

const formatAmt = (v: number) => `₹${Number(v).toLocaleString("en-IN")}`;

export const PaymentUploadConfirmDialog: React.FC<
  PaymentUploadConfirmDialogProps
> = ({ open, setOpen, data, onConfirm, isLoading }) => {
  const [selectedIds, setSelectedIds] = useState<number[]>([]);

  useEffect(() => {
    // Select all conflicts by default
    if (data?.conflicts) {
      setSelectedIds(data.conflicts.map((c) => c.db_data.id));
    } else {
      setSelectedIds([]);
    }
  }, [data]);

  if (!data) return null;

  const toggleSelect = (id: number) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const toggleAll = () => {
    if (selectedIds.length === data.conflicts.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(data.conflicts.map((c) => c.db_data.id));
    }
  };

  const handleConfirm = async () => {
    const selectedUpdates = data.conflicts.filter((c) =>
      selectedIds.includes(c.db_data.id),
    );
    await onConfirm({
      new_entries: data.new_entries,
      updates: selectedUpdates,
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-w-5xl max-h-[90vh] flex flex-col">
        <DialogHeader>
          <DialogTitle>Review Upload Data</DialogTitle>
        </DialogHeader>

        <div className="py-4 flex-1 overflow-hidden flex flex-col gap-4">
          <div className="grid grid-cols-3 gap-4">
            <div className="bg-muted p-3 rounded-lg border">
              <p className="text-xs text-muted-foreground uppercase font-bold">
                New Entries
              </p>
              <p className="text-xl font-black text-foreground">
                {data.new_entries.length}
              </p>
              <p className="text-[10px] text-muted-foreground mt-1">
                Will be inserted as Pending
              </p>
            </div>
            <div className="bg-muted p-3 rounded-lg border">
              <p className="text-xs text-muted-foreground uppercase font-bold">
                Exact Matches
              </p>
              <p className="text-xl font-black text-foreground">
                {data.exact_matches}
              </p>
              <p className="text-[10px] text-muted-foreground mt-1">
                Will be completely ignored
              </p>
            </div>
            <div className="bg-orange-50 dark:bg-orange-950/30 border border-orange-200 dark:border-orange-900/50 p-3 rounded-lg">
              <p className="text-xs text-orange-600 dark:text-orange-400 uppercase font-bold">
                Data Conflicts
              </p>
              <p className="text-xl font-black text-orange-700 dark:text-orange-300">
                {data.conflicts.length}
              </p>
              <p className="text-[10px] text-orange-600/80 mt-1">
                Found existing rows with different amounts/dates
              </p>
            </div>
          </div>

          {data.conflicts.length > 0 && (
            <div className="flex-1 overflow-auto border rounded-lg mt-2">
              <Table>
                <TableHeader className="sticky top-0 bg-background z-10">
                  <TableRow>
                    <TableHead className="w-10">
                      <button onClick={toggleAll} className="flex items-center">
                        {selectedIds.length === data.conflicts.length ? (
                          <CheckSquare className="w-4 h-4 text-primary" />
                        ) : selectedIds.length > 0 ? (
                          <Square className="w-4 h-4 text-primary/60" />
                        ) : (
                          <Square className="w-4 h-4" />
                        )}
                      </button>
                    </TableHead>
                    <TableHead>Ref No & Party</TableHead>
                    <TableHead>Current Status</TableHead>
                    <TableHead className="min-w-[200px]">Amount Change</TableHead>
                    <TableHead className="min-w-[200px]">Date Change</TableHead>
                    <TableHead className="min-w-[200px]">Due Date Change</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.conflicts.map((conflict) => {
                    const db = conflict.db_data;
                    const file = conflict.file_data;
                    const isSelected = selectedIds.includes(db.id);
                    const amtChanged = db.amount !== file.amount;
                    const dateChanged = db.date !== file.date;
                    const dueChanged = db.due_date !== file.due_date;

                    return (
                      <TableRow
                        key={db.id}
                        className={isSelected ? "bg-primary/5" : ""}
                        onClick={() => toggleSelect(db.id)}
                      >
                        <TableCell>
                          {isSelected ? (
                            <CheckSquare className="w-4 h-4 text-primary" />
                          ) : (
                            <Square className="w-4 h-4 text-muted-foreground" />
                          )}
                        </TableCell>
                        <TableCell>
                          <p className="font-bold text-xs">{file.ref_no}</p>
                          <p className="text-xs text-muted-foreground">
                            {file.party_name}
                          </p>
                        </TableCell>
                        <TableCell>
                          <span className="text-[10px] bg-muted px-2 py-1 rounded-md font-medium border">
                            {db.status}
                          </span>
                        </TableCell>
                        <TableCell>
                          {amtChanged ? (
                            <div className="flex items-center gap-2 text-xs">
                              <span className="text-muted-foreground line-through">
                                {formatAmt(db.amount)}
                              </span>
                              <ArrowRight className="w-3 h-3 text-orange-500" />
                              <span className="font-bold text-foreground">
                                {formatAmt(file.amount)}
                              </span>
                            </div>
                          ) : (
                            <span className="text-xs text-muted-foreground">
                              {formatAmt(db.amount)}
                            </span>
                          )}
                        </TableCell>
                        <TableCell>
                          {dateChanged ? (
                            <div className="flex items-center gap-2 text-xs">
                              <span className="text-muted-foreground line-through">
                                {formatDateGlobal(db.date)}
                              </span>
                              <ArrowRight className="w-3 h-3 text-orange-500" />
                              <span className="font-bold text-foreground">
                                {formatDateGlobal(file.date)}
                              </span>
                            </div>
                          ) : (
                            <span className="text-xs text-muted-foreground">
                              {formatDateGlobal(db.date)}
                            </span>
                          )}
                        </TableCell>
                        <TableCell>
                          {dueChanged ? (
                            <div className="flex items-center gap-2 text-xs">
                              <span className="text-muted-foreground line-through">
                                {formatDateGlobal(db.due_date)}
                              </span>
                              <ArrowRight className="w-3 h-3 text-orange-500" />
                              <span className="font-bold text-foreground">
                                {formatDateGlobal(file.due_date)}
                              </span>
                            </div>
                          ) : (
                            <span className="text-xs text-muted-foreground">
                              {formatDateGlobal(db.due_date)}
                            </span>
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </div>

        <DialogFooter className="mt-4 shrink-0">
          <Button
            variant="outline"
            onClick={() => setOpen(false)}
            disabled={isLoading}
          >
            Cancel
          </Button>
          <Button
            onClick={handleConfirm}
            disabled={
              isLoading ||
              (data.new_entries.length === 0 && selectedIds.length === 0)
            }
          >
            {isLoading
              ? "Processing..."
              : `Confirm ${data.new_entries.length} Inserts & ${selectedIds.length} Updates`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
