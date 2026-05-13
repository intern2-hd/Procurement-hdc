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

import { toast } from "sonner";

import { PrintLabelService } from "@/middleware/services/product-master/PrintLabelService";

type SwiggyFinalLabelDialogProps = {
  open: boolean;
  onClose: (v: boolean) => void;

  items: any[];

  vinculumInvoice?: any;
};

export default function SwiggyFinalLabelDialog({
  open,
  onClose,
  items,
  vinculumInvoice,
}: SwiggyFinalLabelDialogProps) {

  // ---------------------------------------------------
  // STATES
  // ---------------------------------------------------

  const [rows, setRows] =
    useState<any[]>([]);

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

    const formatted =
      swiggyItems.map((item) => ({

        // -----------------------------------
        // PRODUCT
        // -----------------------------------

        sku:
          item.sku_name || "",

        productName:
          item.product_description || "",

        barcode:
          item.barcode || "",

        // -----------------------------------
        // SWIGGY
        // -----------------------------------

        swiggyItemCode:
          item.item_code || "",

        poNumber:
          vinculumInvoice?.po_number ||
          "",

        invoiceNumber:
          vinculumInvoice?.invoice_no ||
          "",

        // -----------------------------------
        // MANUAL INPUTS
        // -----------------------------------

        qty: "",

        monthYear:
          "",

        // -----------------------------------
        // STATIC
        // -----------------------------------

        barcodetype:
          "swiggyFLabel",
      }));

    setRows(formatted);
  };

  // ---------------------------------------------------
  // UPDATE FIELD
  // ---------------------------------------------------

  const updateField = (
    index: number,
    field: string,
    value: any
  ) => {

    setRows((old) => {

      const copy = [...old];

      copy[index][field] = value;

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
          "No rows found"
        );

        return;
      }

      // -----------------------------------
      // VALIDATION
      // -----------------------------------

      const invalid =
        rows.find(
          (r) =>
            !r.qty ||
            Number(r.qty) <= 0
        );

      if (invalid) {

        toast.error(
          "Please enter quantity for all rows"
        );

        return;
      }

      try {

        setIsPrinting(true);

        const response =
          await PrintLabelService.generateLabel({

            // -----------------------------------
            // EXISTING API FIELDS
            // -----------------------------------

            sku:
              rows.map(
                (r) => r.sku
              ),

            productName:
              rows.map(
                (r) => r.productName
              ),

            barcode:
              rows.map(
                (r) => r.barcode
              ),

            quantity:
              rows.map(
                (r) =>
                  Number(r.qty)
              ),

            barcodetype:
              rows.map(
                () =>
                  "swiggyFLabel"
              ),

            // -----------------------------------
            // NOT USED BUT REQUIRED
            // -----------------------------------

            price:
              rows.map(
                () => ""
              ),

            category:
              rows.map(
                () => ""
              ),

            // -----------------------------------
            // NEW SWIGGY LABEL DATA
            // -----------------------------------

            swiggy_item_code:
              rows.map(
                (r) =>
                  r.swiggyItemCode
              ),

            po_number:
              rows.map(
                (r) =>
                  r.poNumber
              ),

            invoice_number:
              rows.map(
                (r) =>
                  r.invoiceNumber
              ),

            month_year:
              rows.map(
                (r) =>
                  r.monthYear
              ),
          });

        PrintLabelService.openPdf(
          response
        );

        toast.success(
          "Final labels generated"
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

      <DialogContent className="max-w-7xl">

        <DialogHeader>

          <DialogTitle>
            Swiggy Final Labels
          </DialogTitle>

          <DialogDescription>
            Generate final Vinculum barcode labels
          </DialogDescription>

        </DialogHeader>

        {/* --------------------------------------------------- */}
        {/* TABLE */}
        {/* --------------------------------------------------- */}

        <div className="
          border
          rounded-xl
          overflow-auto
          max-h-[600px]
        ">

          <Table className="min-w-[1500px]">

            <TableHeader>

              <TableRow>

                <TableHead>
                  SKU
                </TableHead>

                <TableHead>
                  Product
                </TableHead>

                <TableHead>
                  Barcode
                </TableHead>

                <TableHead>
                  Swiggy Item Code
                </TableHead>

                <TableHead>
                  PO Number
                </TableHead>

                <TableHead>
                  Invoice Number
                </TableHead>

                <TableHead>
                  Month & Year
                </TableHead>

                <TableHead>
                  Qty
                </TableHead>

              </TableRow>

            </TableHeader>

            <TableBody>

              {
                rows.map(
                  (row, index) => (

                    <TableRow
                      key={index}
                    >

                      <TableCell>
                        {
                          row.sku
                        }
                      </TableCell>

                      <TableCell className="
                        max-w-[300px]
                      ">
                        {
                          row.productName
                        }
                      </TableCell>

                      <TableCell>
                        {
                          row.barcode
                        }
                      </TableCell>

                      <TableCell>
                        {
                          row.swiggyItemCode
                        }
                      </TableCell>

                      <TableCell>
                        {
                          row.poNumber ||
                          "-"
                        }
                      </TableCell>

                      <TableCell>
                        {
                          row.invoiceNumber ||
                          "-"
                        }
                      </TableCell>

                      <TableCell>

                        <Input
                          placeholder="FEB 2025"
                          value={
                            row.monthYear
                          }
                          onChange={(e) =>
                            updateField(
                              index,
                              "monthYear",
                              e.target.value
                            )
                          }
                        />

                      </TableCell>

                      <TableCell className="w-[120px]">

                        <Input
                          type="number"
                          min={1}
                          value={row.qty}
                          onChange={(e) =>
                            updateField(
                              index,
                              "qty",
                              e.target.value
                            )
                          }
                        />

                      </TableCell>

                    </TableRow>
                  )
                )
              }

            </TableBody>

          </Table>

        </div>

        {/* --------------------------------------------------- */}
        {/* FOOTER */}
        {/* --------------------------------------------------- */}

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

            {
              isPrinting
                ? "Generating..."
                : "Generate Final Labels"
            }

          </Button>

        </DialogFooter>

      </DialogContent>

    </Dialog>
  );
}