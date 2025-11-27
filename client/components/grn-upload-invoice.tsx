// GrnUploadComponent.jsx

import { useEffect, useState } from "react";
import { Button } from "./ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "./ui/input";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { ProcurementPoProcessingInvoiceService } from "@/middleware/services/procurement/po_processing_invoice";
// Import necessary UI components (e.g., Input, Label, Button)

export default function GrnUploadComponent({ gateEntryData, invoiceData, onGrnSubmitSuccess }) {
    
    // 🚨 ADD THIS CHECK: Safely exit if invoiceData is null or undefined
    if (!invoiceData) {
        console.warn("GrnUploadComponent: invoiceData is missing.");
        return (
            <div className="text-red-500 dark:text-red-400 p-4 border rounded-md">
                Error: Invoice data not available for GRN process.
            </div>
        );
    }
    
    // --- Destructure the required data after the null check ---
    const { invoice_id, file_name, purchase_booking_number, } = invoiceData;
    const gateEntryId = gateEntryData.id;

    // --- State Management (Add actual state for inputs) ---
    const [grnNumber, setGrnNumber] = useState("");
    const [grnDate, setGrnDate] = useState("");
    const [isLoading, setIsLoading] = useState(false);

    // --- Placeholder API Service (Replace with actual service call) ---
    

    const handleSubmit = async () => {
        if (!grnNumber ) {
            toast.error("Please enter both GRN Number and Date.");
            
            return;
        }


        try {
            setIsLoading(true);
            
            const payload = {
                gate_entry_id: gateEntryId,
                invoice_id: invoice_id,
                grn_number: grnNumber,
               
                // Add any other required fields
            };



            // 1. API Call to save GRN
            await ProcurementPoProcessingInvoiceService.updatePoInvoice(invoice_id,payload); 
            
            // 2. Success message (Use actual toast library)
            // toast.success("GRN submitted successfully!");
            console.log("GRN submitted successfully:", payload);
            toast.success("GRN submitted successfully!");


            // 3. Call the success handler (Triggers refetch in parent)
            onGrnSubmitSuccess(); 

        } catch (error) {
            // toast.error("Failed to submit GRN.");
            console.error("GRN submission failed:", error);
        } finally {
            setIsLoading(false);
        }
    };

    return (
        <div className="grn-upload-form space-y-4">
            <h3 className="text-lg font-semibold dark:text-white">
                Upload GRN for Invoice: <span className="font-medium text-blue-500">{file_name}</span>
            </h3>
            <p className="text-sm text-gray-500 dark:text-gray-400">
                PO Number: {invoice_id || "N/A"}**
            </p>

            {/* GRN Number Field */}
            <div className="space-y-2">
                {/* Use imported Label/Input components from shadcn/ui */}
                <Label htmlFor="grn-number">GRN Number *</Label>
                <Input 
                    id="grn-number"
                    value={grnNumber}
                    onChange={(e) => setGrnNumber(e.target.value)}
                    disabled={isLoading}
                />
            </div>

           
            
            {/* Submit Button */}
            <Button 
                onClick={handleSubmit} 
                disabled={isLoading || !grnNumber}
                className="w-full"
            >
                {isLoading ? (
                    <Loader2 className="animate-spin w-4 h-4 mr-2" />
                ) : (
                    "Submit GRN and Complete Entry"
                )}
            </Button>
        </div>
    );
}