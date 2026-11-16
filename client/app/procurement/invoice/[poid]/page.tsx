'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import UploadInvoiceDialog from '@/components/invoice-upload-dialog';
import { useParams, useRouter } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

// This is the main page component for a specific vendor's PO
export default function VendorInvoicePage() {
  const params = useParams<{ poid: string }>();
  const router = useRouter();
  const [isUploadOpen, setIsUploadOpen] = useState(false);
  const poId = params.poid ?? '';

  // This is the placeholder for the function that will be called after a successful upload.
  // The actual backend connection will be added here later.
  const handleUploadSuccess = () => {
    console.log(`Invoice upload successful for PO ID: ${poId}`);
    // Here, you would eventually refresh the data on the page
  };

  return (
    <div className="flex justify-center p-6 sm:p-10">
      <Card className="w-full max-w-4xl">
        <CardHeader className="flex flex-row items-center justify-between">
          <div className="flex items-center space-x-2">
            {/* Button to go back to the previous page */}
            <Button
              variant="ghost"
              size="icon"
              onClick={() => router.back()}
              className="rounded-full"
            >
              <ArrowLeft className="h-5 w-5" />
            </Button>
            <CardTitle>Invoice for PO #{poId}</CardTitle>
          </div>

          {/* Button to open the upload dialog */}
          <Button onClick={() => setIsUploadOpen(true)}>
            Upload Invoice
          </Button>
        </CardHeader>

        <CardContent>
          <div className="h-[400px] flex items-center justify-center text-muted-foreground border-2 border-dashed rounded-md">
            {/* This is a placeholder for the invoice table which will be added later */}
            Invoice list will be displayed here...
          </div>
        </CardContent>
      </Card>

      {/* The invoice upload dialog component */}
      <UploadInvoiceDialog
        open={isUploadOpen}
        onCloseAction={() => setIsUploadOpen(false)}
        poId={poId}
        onUploadSuccessAction={handleUploadSuccess}
      />
    </div>
  );
}
