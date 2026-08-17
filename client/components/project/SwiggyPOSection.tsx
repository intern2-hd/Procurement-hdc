"use client";

import React, {
  useEffect,
  useState,
} from "react";

import { toast } from "sonner";

import { Button } from "@/components/ui/button";

import {
  Card,
  CardContent,
} from "@/components/ui/card";

import { Skeleton } from "@/components/ui/skeleton";

import { Badge } from "@/components/ui/badge";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

import { Input } from "@/components/ui/input";

import { SwiggyServices } from "@/middleware/services/project-house/SwiggyServices";

import SwiggyPrintLabelDialog from "../../components/project/SwiggyPrintLabel";

import SwiggyCheckList from "./SwiggyCheckList";
import SwiggyVinculumSection from "./SwiggyVinculumSection";
import SwiggyFinalLabelDialog from "./SwiggyFinalLaeblDialog";

interface Props {
  ticketId: number;
}

const SwiggyPOSection: React.FC<Props> = ({
  ticketId,
}) => {

  // ---------------------------------------------------
  // STATES
  // ---------------------------------------------------

  const [file, setFile] =
    useState<File | null>(null);

  const [loading, setLoading] =
    useState(false);

  const [loadingFile, setLoadingFile] =
    useState(true);

  const [generatingExcel, setGeneratingExcel] =
    useState(false);

  const [existingFile, setExistingFile] =
    useState<any>(null);

  const [details, setDetails] =
    useState<any>(null);

  const [error, setError] =
    useState("");

  const [showPrintDialog, setShowPrintDialog] =
    useState(false);


  
  const [
  showFinalLabelDialog,
  setShowFinalLabelDialog
] = useState(false);
  // ---------------------------------------------------
  // LOAD FILES
  // ---------------------------------------------------

  useEffect(() => {

    loadUploadedFiles();

  }, []);

  // ---------------------------------------------------
  // GET FILE LIST
  // ---------------------------------------------------

  const loadUploadedFiles = async () => {

    try {

      setLoadingFile(true);

      const response =
        await SwiggyServices.getSwiggyFiles(
          String(ticketId)
        );

      if (
        response &&
        response.length > 0
      ) {

        const latest = response[0];

        setExistingFile(latest);

        loadFileDetails(
          latest.file_id
        );
      }

    } catch (err) {

      console.error(err);

      toast.error(
        "Failed loading Swiggy files"
      );

    } finally {

      setLoadingFile(false);
    }
  };

  // ---------------------------------------------------
  // GET FILE DETAILS
  // ---------------------------------------------------

  const loadFileDetails = async (
    fileId: number
  ) => {

    try {

      const response =
        await SwiggyServices.getSwiggyFileDetails(
          String(fileId)
        );

        console.log("File Details:", response);
        

      setDetails(response);

    } catch (err) {

      console.error(err);

      toast.error(
        "Failed loading file details"
      );
    }
  };

  // ---------------------------------------------------
  // UPLOAD FILE
  // ---------------------------------------------------

  const handleUpload = async () => {

    if (!file) {

      toast.error(
        "Please select file"
      );

      return;
    }

    try {

      setLoading(true);

      setError("");

      await SwiggyServices.uploadSwiggyFile(
        String(ticketId),
        file
      );

      toast.success(
        "Swiggy file uploaded successfully"
      );

      setFile(null);

      loadUploadedFiles();

    } catch (err: any) {

      console.error(err);

      setError(
        err?.body?.message ||
        err?.message ||
        "Upload failed"
      );

    } finally {

      setLoading(false);
    }
  };

  // ---------------------------------------------------
  // UPDATE FILE
  // ---------------------------------------------------

  const handleReplaceFile = async () => {

    if (
      !file ||
      !existingFile
    ) {

      toast.error(
        "Please select file"
      );

      return;
    }

    try {

      setLoading(true);

      await SwiggyServices.updateSwiggyFile(
        String(existingFile.file_id),
        file
      );

      toast.success(
        "File updated successfully"
      );

      setFile(null);

      loadUploadedFiles();

    } catch (err) {

      console.error(err);

      toast.error(
        "Failed updating file"
      );

    } finally {

      setLoading(false);
    }
  };

  // ---------------------------------------------------
  // GENERATE EXCEL
  // ---------------------------------------------------

  const handleGenerateExcel = async () => {

    if (!existingFile?.file_id) {

      toast.error(
        "Invalid file"
      );

      return;
    }

    try {

      setGeneratingExcel(true);

      await SwiggyServices.generateSwiggyExcel(
        String(existingFile.file_id)
      );

      toast.success(
        "Excel generated successfully"
      );

      loadFileDetails(
        existingFile.file_id
      );

    } catch (err) {

      console.error(err);

      toast.error(
        "Failed generating excel"
      );

    } finally {

      setGeneratingExcel(false);
    }
  };

  // ---------------------------------------------------
  // LOADING
  // ---------------------------------------------------

  if (loadingFile) {

    return (

      <Card>

        <CardContent className="p-6">

          <Skeleton className="h-10 w-full" />

        </CardContent>

      </Card>
    );
  }

  // ---------------------------------------------------
  // UI
  // ---------------------------------------------------

  return (

    <>

      <Card className="rounded-2xl shadow-sm">

        <CardContent className="p-6">

          {/* HEADER */}

          <div className="
            flex
            items-center
            justify-between
          ">

            <div>

              <h2 className="
                text-2xl
                font-semibold
              ">
                Swiggy PO Upload
              </h2>

              <p className="
                text-sm
                text-gray-500
                mt-1
              ">
                Upload & manage Swiggy PO files
              </p>

            </div>

            {
              details && (

                <div className="
                  flex
                  gap-2
                ">

                  <Badge variant="outline">
                    {
                      details.processing_status ||
                      "processed"
                    }
                  </Badge>

                  <Badge>
                    {
                      details.mapping_status ||
                      "mapped"
                    }
                  </Badge>

                </div>
              )
            }

          </div>

          {/* ----------------------------------- */}
          {/* NO FILE */}
          {/* ----------------------------------- */}

          {
            !existingFile && (

              <div className="
                mt-8
                border
                rounded-2xl
                p-6
                space-y-4
              ">

                <Input
                  type="file"
                  accept="
                    .xlsx,
                    .xls,
                    .csv,
                    .pdf
                  "
                  onChange={(e) => {

                    if (
                      e.target.files?.[0]
                    ) {

                      setFile(
                        e.target.files[0]
                      );
                    }
                  }}
                />

                <Button
                  onClick={handleUpload}
                  disabled={
                    loading || !file
                  }
                >
                  {
                    loading
                      ? "Uploading..."
                      : "Upload Swiggy PO"
                  }
                </Button>

              </div>
            )
          }

          {/* ----------------------------------- */}
          {/* EXISTING FILE */}
          {/* ----------------------------------- */}

          {
            existingFile && (

              <div className="
                mt-8
                space-y-6
              ">

                {/* SUMMARY */}

                <div className="
                  grid
                  grid-cols-1
                  md:grid-cols-4
                  gap-4
                ">

                  <div className="
                    border
                    rounded-2xl
                    p-5
                  ">

                    <div className="
                      text-sm
                      text-gray-500
                    ">
                      PO Number
                    </div>

                    <div className="
                      text-lg
                      font-semibold
                      mt-2
                    ">
                      {
                        existingFile.po_number ||
                        "-"
                      }
                    </div>

                  </div>

                  <div className="
                    border
                    rounded-2xl
                    p-5
                  ">

                    <div className="
                      text-sm
                      text-gray-500
                    ">
                      Total Items
                    </div>

                    <div className="
                      text-lg
                      font-semibold
                      mt-2
                    ">
                      {
                        existingFile.total_items ||
                        0
                      }
                    </div>

                  </div>

                  <div className="
                    border
                    rounded-2xl
                    p-5
                  ">

                    <div className="
                      text-sm
                      text-gray-500
                    ">
                      Mapped
                    </div>

                    <div className="
                      text-lg
                      font-semibold
                      text-green-600
                      mt-2
                    ">
                      {
                        existingFile.mapped_items ||
                        0
                      }
                    </div>

                  </div>

                  <div className="
                    border
                    rounded-2xl
                    p-5
                  ">

                    <div className="
                      text-sm
                      text-gray-500
                    ">
                      Unmapped
                    </div>

                    <div className="
                      text-lg
                      font-semibold
                      text-red-600
                      mt-2
                    ">
                      {
                        existingFile.unmapped_items ||
                        0
                      }
                    </div>

                  </div>

                </div>

                {/* FILE STATUS */}

                <div className="
                  border
                  rounded-2xl
                  p-5
                  bg-gray-50
                ">

                  <div className="
                    flex
                    items-center
                    justify-between
                  ">

                    <div>

                      <div className="
                        font-semibold
                      ">
                        Uploaded File
                      </div>

                      <div className="
                        text-sm
                        text-gray-500
                        mt-1
                      ">
                        Swiggy PO uploaded successfully
                      </div>

                    </div>

                    <div className="
                      text-xs
                      px-3
                      py-1
                      rounded-full
                      bg-green-100
                      text-green-700
                    ">
                      Uploaded
                    </div>

                  </div>

                </div>

                {/* ACTIONS */}

                <div className="
                  flex
                  flex-wrap
                  gap-3
                ">

                  <a
                    href={
                      existingFile.file_url
                    }
                    target="_blank"
                  >

                    <Button variant="outline">
                      Open Uploaded File
                    </Button>

                  </a>

                  <Button
                    onClick={() =>
                      setShowPrintDialog(true)
                    }
                  >
                    Print Labels
                  </Button>

                  {
  details?.vinculum_invoice?.invoice_no && (

    <Button
      variant="secondary"
      onClick={() =>
        setShowFinalLabelDialog(true)
      }
    >
      Final Labels
    </Button>
  )
}

                  <Button
                    onClick={
                      handleGenerateExcel
                    }
                    disabled={
                      generatingExcel
                    }
                  >
                    {
                      generatingExcel
                        ? "Generating..."
                        : "Generate Excel"
                    }
                  </Button>


                  

                </div>

                {/* GENERATED EXCEL */}

                {
                  details?.generated_excel_url && (

                    <div className="
                      border
                      border-green-200
                      bg-green-50
                      rounded-2xl
                      p-5
                    ">

                      <div className="
                        flex
                        items-center
                        justify-between
                      ">

                        <div>

                          <div className="
                            font-semibold
                          ">
                            Generated Excel Ready
                          </div>

                          <div className="
                            text-sm
                            text-gray-500
                            mt-1
                          ">
                            Final processed excel generated successfully
                          </div>

                        </div>

                        <a
                          href={
                            details.generated_excel_url
                          }
                          target="_blank"
                        >

                          <Button>
                            Download Excel
                          </Button>

                        </a>

                      </div>

                    </div>
                  )
                }

                {/* UPDATE FILE */}

                <div className="
                  border-t
                  pt-6
                  space-y-4
                ">

                  <div className="
                    font-medium
                  ">
                    Replace Existing File
                  </div>

                  <Input
                    type="file"
                    accept="
                      .xlsx,
                      .xls,
                      .csv,
                      .pdf
                    "
                    onChange={(e) => {

                      if (
                        e.target.files?.[0]
                      ) {

                        setFile(
                          e.target.files[0]
                        );
                      }
                    }}
                  />

                  <Button
                    variant="secondary"
                    onClick={
                      handleReplaceFile
                    }
                    disabled={
                      loading || !file
                    }
                  >
                    {
                      loading
                        ? "Updating..."
                        : "Update File"
                    }
                  </Button>

                </div>

                {/* ITEMS */}

                {
                  details?.items?.length > 0 ? (

                    <div className="
                      border
                      rounded-2xl
                      overflow-auto
                    ">

                      <Table>

                        <TableHeader className="
                          bg-gray-100
                        ">

                          <TableRow>

                            <TableHead>
                              Item Code
                            </TableHead>

                            <TableHead>
                              Product
                            </TableHead>

                            <TableHead>
                              SKU
                            </TableHead>

                            <TableHead>
                              Qty
                            </TableHead>

                            <TableHead>
                              Barcode
                            </TableHead>

                            <TableHead>
                              Status
                            </TableHead>

                          </TableRow>

                        </TableHeader>

                        <TableBody>

                          {
                            details.items.map(
                              (
                                item: any,
                                idx: number
                              ) => (

                                <TableRow
                                  key={idx}
                                >

                                  <TableCell>
                                    {
                                      item.item_code
                                    }
                                  </TableCell>

                                  <TableCell>
                                    {
                                      item.sku_name ||
                                      item.product_description ||
                                      "-"
                                    }
                                  </TableCell>

                                  <TableCell>
                                    {
                                      item.sku_id ||
                                      "-"
                                    }
                                  </TableCell>

                                  <TableCell>
                                    {
                                      item.qty
                                    }
                                  </TableCell>

                                  <TableCell>
                                    {
                                      item.barcode ||
                                      "-"
                                    }
                                  </TableCell>

                                  <TableCell>

                                    <span
                                      className={`
                                        inline-flex
                                        items-center
                                        px-3
                                        py-1
                                        rounded-full
                                        text-xs
                                        font-medium
                                        ${
                                          item.mapping_status ===
                                          "mapped"
                                            ? "bg-green-100 text-green-700"
                                            : "bg-red-100 text-red-700"
                                        }
                                      `}
                                    >

                                      {
                                        item.mapping_status
                                      }

                                    </span>

                                  </TableCell>

                                </TableRow>
                              )
                            )
                          }

                        </TableBody>

                      </Table>

                    </div>

                  ) : (

                    <div className="
                      border
                      rounded-2xl
                      p-10
                      text-center
                      text-gray-500
                    ">
                      No items found
                    </div>
                  )
                }

              </div>
            )
          }

          {/* ERROR */}

          {
            error && (

              <div className="
                mt-6
                border
                border-red-200
                bg-red-50
                text-red-600
                rounded-2xl
                p-4
                text-sm
              ">

                {error}

              </div>
            )
          }

        </CardContent>

      </Card>

      {
  existingFile?.file_id && (

    <div className="mt-8 space-y-8">
      <SwiggyVinculumSection
        swiggyFileId={existingFile.file_id}
        existingInvoice={details?.vinculum_invoice}
      />
      <SwiggyCheckList
        fileId={existingFile.file_id}
        initialApproved={existingFile.is_dispatch_approved}
        approvalRemarks={existingFile.approval_remarks}
        approvedAt={existingFile.approved_at}
        ticketDeadline={existingFile.ticket_deadline}
        totalAmount={details?.items?.reduce((acc: number, item: any) => acc + (item.total_amount || 0), 0) || 0}
        courierCharges={existingFile.courier_charges}
        isCourierChargeAvailable={existingFile.is_courier_charge_available}
        securityOtp={existingFile.security_otp}
      />

    </div>
  )
}

      {/* PRINT LABEL */}

      <SwiggyPrintLabelDialog
        open={showPrintDialog}
        onClose={setShowPrintDialog}
        items={details?.items || []}
      />

      <SwiggyFinalLabelDialog
  open={showFinalLabelDialog}
  onClose={setShowFinalLabelDialog}
  items={details?.items || []}
  vinculumInvoice={
    details?.vinculum_invoice
  }
  poNumber={
    details?.po_number
  }
/>

    </>
  );
};

export default SwiggyPOSection;