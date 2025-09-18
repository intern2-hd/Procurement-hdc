"use client";

import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { OpenPurchaseOrderService } from "@/middleware/services/procurement/OpenPurchaseOrderService";
import { Button } from "@/components/ui/button";
import AddInvoiceForm from "@/components/add-invoice-form"
import useStore from "@/stores/authStore";
import { ClipLoader } from "react-spinners";
import {InvoiceDialog} from "@/components/ui/InvoiceUpload"


export default function PoProcessingViewPage() {
  const params = useParams();
  const validationToken = useStore((state) => state.validationToken);
  const router = useRouter();
  const searchParams = useSearchParams();
  const orderNumberArray = params.order_number as string[];  // Ensure typing
  const order_number = orderNumberArray.join("/");
  

  const checkValidation = async () => {
    const valid = await validationToken();
    if (!valid) router.push("/auth/login");
  };

  const [poDetails,setPoDetails] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isInvoiceDialogOpen, setIsInvoiceDialogOpen] = useState(false);
  const [uploadedInvoiceFile, setUploadedInvoiceFile] = useState<File | null>(null);

  const loadDetails = async ()=>{

    if(order_number){
      try{

        const data = await OpenPurchaseOrderService.getPoProcessing(order_number)

        setPoDetails(data);
        console.log(data);

      }
      catch(err){

        console.log(err,"Po_order not found");

      }
      finally{
        setIsLoading(false);
      }
    }
  }
  const handleInvoiceUpload = (file: File) => {
    console.log("Uploaded invoice file:", file);
    setUploadedInvoiceFile(file);
    setIsInvoiceDialogOpen(false);
  };

  useEffect(()=>{
    checkValidation();
    loadDetails();
  },[order_number])

  if (isLoading) {
  return (
    <div className="flex items-center justify-center h-screen">
      <ClipLoader size={50} color="#3b82f6" />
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

      {/* Pass poDetails, order_number, and uploadedInvoiceFile to the AddInvoiceForm */}
      <AddInvoiceForm
        poDetails={poDetails}
        order_number={order_number}
        uploadedInvoiceFile={uploadedInvoiceFile}
      />
    </div>
  );
}
