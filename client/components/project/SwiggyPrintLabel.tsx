"use client";

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";

import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "@/components/ui/table";

import { Input } from "@/components/ui/input";

import { Button } from "@/components/ui/button";

import { useEffect, useState } from "react";

import { PrintLabelService } from "@/middleware/services/product-master/PrintLabelService";

import { toast } from "sonner";

type SwiggyPrintLabelDialogProps = {
  open: boolean;
  onClose: (v: boolean) => void;
  items: any[];
};

export default function SwiggyPrintLabelDialog({
  open,
  onClose,
  items,
}: SwiggyPrintLabelDialogProps) {

  const [rows, setRows] = useState<any[]>([]);

  const [skipped, setSkipped] = useState<any[]>([]);

  const [isPrinting, setIsPrinting] =
    useState(false);

  // ---------------------------------------------------
  // LOAD ROWS
  // ---------------------------------------------------

  useEffect(() => {

    if (!open) return;

    processRows(items);

  }, [open, items]);

  // ---------------------------------------------------
  // PROCESS ROWS
  // ---------------------------------------------------

  const processRows = (
    swiggyItems: any[]
  ) => {

    const valid: any[] = [];

    const skippedRows: any[] = [];

    swiggyItems.forEach((item) => {

      if (!item.sku_id) {

        skippedRows.push({

          itemCode: item.item_code,

          reason: "SKU not mapped",
        });

        return;
      }

      valid.push({

        sku: item.sku_name,

        itemCode: item.item_code,

        productName:
          
          item.product_description,

        price:
          item.mrp,

        qty:
          Number(item.qty || 0),

        barcode:
          item.barcode,

        category:
          item.category || "",

        barcodetype:
          "general",

        city:
          item.ship_city,

        state:
          item.ship_state,
      });

    });

    setRows(valid);

    setSkipped(skippedRows);
  };

  // ---------------------------------------------------
  // UPDATE CATEGORY
  // ---------------------------------------------------

  const updateCategory = (
    index: number,
    value: string
  ) => {

    setRows((old) => {

      const copy = [...old];

      copy[index].category = value;

      return copy;
    });
  };

  // ---------------------------------------------------
  // UPDATE QTY
  // ---------------------------------------------------

  const updateQty = (
    index: number,
    value: number
  ) => {

    setRows((old) => {

      const copy = [...old];

      copy[index].qty = value;

      return copy;
    });
  };

  // ---------------------------------------------------
  // GENERATE LABEL
  // ---------------------------------------------------

  const handleGenerateLabel =
    async () => {

      if (isPrinting) return;

      if (!rows.length) {

        toast.error(
          "No valid rows found"
        );

        return;
      }

      setIsPrinting(true);

      try {

        const response =
          await PrintLabelService.generateLabel({

            sku: rows.map(
              (r) => r.sku
            ),

            productName:
              rows.map(
                (r) => r.productName
              ),

            price:
              rows.map(
                (r) => r.price
              ),

            barcode:
              rows.map(
                (r) => r.barcode
              ),

            quantity:
              rows.map(
                (r) => r.qty
              ),

            category:
              rows.map(
                (r) => r.category
              ),

            barcodetype:
              rows.map(
                (r) => r.barcodetype
              ),
          });

        PrintLabelService.openPdf(
          response
        );

        toast.success(
          "Labels generated"
        );

        onClose(false);

      } catch (err) {

        console.error(err);

        toast.error(
          "Failed generating labels"
        );

      } finally {

        setIsPrinting(false);
      }
    };

  // ---------------------------------------------------
  // UI
  // ---------------------------------------------------

  return (

    <Dialog
      open={open}
      onOpenChange={onClose}
    >

      <DialogContent className="max-w-6xl">

        <DialogHeader>

          <DialogTitle>
            Swiggy Print Labels
          </DialogTitle>

          <DialogDescription>
            Print mapped Swiggy PO labels
          </DialogDescription>

        </DialogHeader>

        <div className="space-y-4 py-4">

          {/* SKIPPED */}

          {skipped.length > 0 && (

            <div className="
              border
              border-red-200
              bg-red-50
              rounded-lg
              p-4
              text-sm
            ">

              <div className="font-semibold mb-2">
                Skipped Items
              </div>

              {skipped.map((s, i) => (

                <div key={i}>

                  Item Code{" "}
                  <b>{s.itemCode}</b>
                  {" - "}
                  {s.reason}

                </div>
              ))}

            </div>
          )}

          {/* TABLE */}

          {rows.length > 0 ? (

            <div className="
              border
              rounded-lg
              overflow-auto
              max-h-[500px]
            ">

              <Table className="min-w-[1200px]">

                <TableHeader>

                  <TableRow>

                    <TableHead>
                      SKU
                    </TableHead>

                    <TableHead>
                      Item Code
                    </TableHead>

                    <TableHead>
                      Product
                    </TableHead>

                    <TableHead>
                      Price
                    </TableHead>

                    <TableHead>
                      Barcode
                    </TableHead>

                    <TableHead>
                      Category
                    </TableHead>

                    <TableHead>
                      Qty
                    </TableHead>

                    <TableHead>
                      City
                    </TableHead>

                    <TableHead>
                      State
                    </TableHead>

                  </TableRow>

                </TableHeader>

                <TableBody>

                  {rows.map((r, i) => (

                    <TableRow key={i}>

                      <TableCell>
                        {r.sku}
                      </TableCell>

                      <TableCell>
                        {r.itemCode}
                      </TableCell>

                      <TableCell>
                        {r.productName}
                      </TableCell>

                      <TableCell>
                        {r.price}
                      </TableCell>

                      <TableCell>
                        {r.barcode}
                      </TableCell>

                      <TableCell>

                        <Input
                          value={r.category}
                          onChange={(e) =>
                            updateCategory(
                              i,
                              e.target.value
                            )
                          }
                        />

                      </TableCell>

                      <TableCell>

                        <Input
                          type="number"
                          value={r.qty}
                          onChange={(e) =>
                            updateQty(
                              i,
                              Number(
                                e.target.value
                              )
                            )
                          }
                        />

                      </TableCell>

                      <TableCell>
                        {r.city}
                      </TableCell>

                      <TableCell>
                        {r.state}
                      </TableCell>

                    </TableRow>
                  ))}

                </TableBody>

              </Table>

            </div>

          ) : (

            <div className="text-sm text-gray-500">
              No valid mapped items found
            </div>
          )}

        </div>

        <DialogFooter>

          <Button
            onClick={
              handleGenerateLabel
            }
            disabled={
              isPrinting ||
              rows.length === 0
            }
          >

            {isPrinting
              ? "Generating..."
              : "Print Labels"}

          </Button>

        </DialogFooter>

      </DialogContent>

    </Dialog>
  );
}