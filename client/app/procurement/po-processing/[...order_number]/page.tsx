"use client";

import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { OpenPurchaseOrderService } from "@/middleware/services/procurement/OpenPurchaseOrderService";
import { Button } from "@/components/ui/button";
import AddInvoiceForm from "@/components/add-invoice-form";
import useStore from "@/stores/authStore";
import { InvoiceDialog } from "@/components/ui/InvoiceUpload";
import { ProcurementPoProcessingInvoiceService } from "@/middleware/services/procurement/po_processing_invoice";
import { Skeleton } from "@/components/ui/skeleton";
import { withAuth } from "@/components/auth/withAuth";

function PoProcessingViewPage() {
  const params = useParams();
  const validationToken = useStore((state) => state.validationToken);
  const router = useRouter();
  const searchParams = useSearchParams();
  const orderNumberArray = params.order_number as string[];
  const order_number = orderNumberArray.join("/");

  const [poDetails, setPoDetails] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isInvoiceDialogOpen, setIsInvoiceDialogOpen] = useState(false);
  const [uploadedInvoiceFile, setUploadedInvoiceFile] = useState<File | null>(null);
  const [isUploadingInvoice, setIsUploadingInvoice] = useState(false);

  const checkValidation = async () => {
    const valid = await validationToken();
    if (!valid) router.push("/auth/login");
  };

  const loadDetails = async () => {
    if (order_number) {
      try {
        const data = await OpenPurchaseOrderService.getPoProcessing(order_number);
        setPoDetails(data);
      } catch (err) {
        console.log(err, "Po_order not found");
      } finally {
        setIsLoading(false);
      }
    }
  };

  const handleInvoiceUpload = async (files: File) => {
    try {
      setIsUploadingInvoice(true);

      const data =
        await ProcurementPoProcessingInvoiceService.uploadPoProcessingInvoice(
          order_number,
          files,
        );

      setUploadedInvoiceFile(data);
      setIsInvoiceDialogOpen(false);
    } catch (err) {
      console.error("Upload failed:", err);
    } finally {
      setIsUploadingInvoice(false);
    }
  };

  useEffect(() => {
    checkValidation();
    loadDetails();
  }, [order_number]);

  // --------------------------
  // PAGE LOADING SKELETON
  // --------------------------
  if (isLoading) {
    return (
      <div className="p-6 space-y-6">
        <Skeleton className="h-8 w-1/3" /> {/* title */}
        <Skeleton className="h-5 w-1/4" /> {/* vendor */}
        <Skeleton className="h-5 w-1/4" /> {/* PO number */}
        <div className="space-y-2">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="flex gap-2">
              <Skeleton className="h-6 w-1/5" />
              <Skeleton className="h-6 w-1/5" />
              <Skeleton className="h-6 w-1/5" />
              <Skeleton className="h-6 w-1/5" />
              <Skeleton className="h-6 w-1/5" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="p-6">
      {/* Button to trigger invoice upload */}
      <Button onClick={() => setIsInvoiceDialogOpen(true)} className="mb-4">
        Upload Invoice
      </Button>

      {/* Invoice Upload Dialog */}
      <InvoiceDialog
        open={isInvoiceDialogOpen}
        setOpen={setIsInvoiceDialogOpen}
        onUpload={handleInvoiceUpload}
      />

      {/* --------------------------
          UPLOADING SKELETON
         -------------------------- */}
      {isUploadingInvoice && (
        <div className="p-4 border rounded-lg bg-gray-800 mb-4 space-y-2">
          <Skeleton className="h-4 w-1/3" />
          <Skeleton className="h-4 w-1/4" />
          <Skeleton className="h-8 w-full" />
        </div>
      )}

      {/* Actual Content */}
      <AddInvoiceForm
        poDetails={poDetails}
        order_number={order_number}
        uploadedInvoiceFile={uploadedInvoiceFile}
      />
    </div>
  );
}

export default withAuth(PoProcessingViewPage, [1, 2, 4, 7, 10]);
