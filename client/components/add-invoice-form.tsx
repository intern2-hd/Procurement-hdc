import { convertDBDateFormat } from "@/middleware/functions/dataUpdate";
import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { useFieldArray, useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { OptimizedCombobox } from "./ui/optimized-combobox";
import { DatePicker } from "./ui/date-picker";
import { Check, Eye, Minus, Pencil, Plus, Trash2, X } from "lucide-react";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "./ui/form";
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
} from "@/components/ui/carousel";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { InventoryInfo } from "./ui/inventory-info";
import { DeleteConfirmationDialog } from "./ui/confirm-delete";
import { differenceInDays, parseISO } from "date-fns";
import { FaSpinner } from "react-icons/fa";
import { Textarea } from "./ui/textarea";
import { Product } from "@/middleware";
import { User } from "@/middleware/models/User";

import { format } from "date-fns";
import { ProcurementPoProcessingInvoiceService } from "@/middleware/services/procurement/po_processing_invoice";
import { ProcurementPoProcessingInvoice } from "@/middleware/models/procurement/po_processing_invoice_service";



interface InvoiceFormProps{
    allSkus: Array<Product>;
    allOwners: Array<User>;
    allVendors: Array<User>;
    poDetails: any
    order_number: string
    uploadedInvoiceFile: any
}

export default function AddInvoiceForm({
  allSkus,
  allOwners,
  allVendors,
  poDetails,
  order_number,
  uploadedInvoiceFile
}: InvoiceFormProps) {
  console.log(poDetails);

  if (!poDetails || !poDetails.po_items?.length) {
    return (
      <div className="p-6">
        <h1 className="text-xl font-semibold text-red-600">
          PO Details not found for Order Number: {order_number}
        </h1>
      </div>
    );
  }

  const firstItem = poDetails.po_items[0];

const [invoices, setInvoices] = useState<any[]>([]);

const [editedInvoices, setEditedInvoices] = useState<Record<string, ProcurementPoProcessingInvoice >>({});



useEffect(() => {
  const fetchInvoices = async () => {
    try {
      const res = await ProcurementPoProcessingInvoiceService.getPoInvoice(order_number);
      setInvoices(res);
    } catch (err) {
      console.error("Failed to fetch invoices:", err);
    }
  };
  fetchInvoices();
}, [order_number, uploadedInvoiceFile]);
  

  return (
    <div className="p-6">
      <h1 className="text-2xl font-bold mb-4">PO Processing - {order_number}</h1>

      <div className="mb-4">
        <strong>Vendor Name:</strong> {firstItem.party_name}
      </div>

      <div className="mb-4">
        <strong>PO Number :</strong> {poDetails.mr_id}
      </div>

      

      <table className="w-full border border-gray-300 rounded-lg">
        <thead className="bg--100">
          <tr>
            <th className="py-2 px-4 border">Item Name</th>
            <th className="py-2 px-4 border">Balance Quantity</th>
            <th className="py-2 px-4 border">ordered_quantity
</th>
            <th className="py-2 px-4 border">Date</th>
            <th className="py-2 px-4 border">Due On</th>
            <th className="py-2 px-4 border">OverDue</th>
            <th className="py-2 px-4 border">Is Open</th>
            <th className="py-2 px-4 border">Rate</th>
            <th className="py-2 px-4 border">Value</th>
          </tr>
        </thead>
        <tbody>
          {poDetails.po_items.map((item: any, index: number) => (
            <tr key={index} className="hover:bg-blue-300">
              <td className="py-2 px-4 border">{item.item_name}</td>
              <td className="py-2 px-4 border">{item.balance_quantity}</td>
              <td className="py-2 px-4 border">{item.ordered_quantity}</td>
              <td className="py-2 px-4 border">
                {format(new Date(item.date), "yyyy-MM-dd")}
              </td>
              <td className="py-2 px-4 border">
                {format(new Date(item.due_on), "yyyy-MM-dd")}
              </td>
              <td className="py-2 px-4 border">
                {item.overdue}

              </td>
              <td className="py-2 px-4 border">
                {item.is_open ? "Yes" : "No"}
              </td>
              <td className="py-2 px-4 border">{item.rate}</td>
              <td className="py-2 px-4 border">{item.value}</td>
            </tr>
          ))}
        </tbody>
      </table>


      {invoices && invoices.length > 0 ? (
  <div className="mt-6 space-y-4">
    <h2 className="text-lg font-bold">Invoice</h2>

    
    {invoices.map((inv) => {
      const draft = editedInvoices[inv.invoice_id] || {};
      const isEditing = draft.isEditing ?? false;

      return (
        <div key={inv.invoice_id} className="p-4 border rounded bg-gray-1000">
          {/* File details */}
          <strong>{inv.file_name}</strong> <br />
          <strong>Invoice Number:</strong> {inv.invoice_id}<br/>
          <span className="text-sm text-gray-600">
            Uploaded At: {inv.created_at}
          </span>
          <br />
          <span className="text-sm text-gray-600">
            Uploaded By: {inv.invoice_uploaded_by_email}

          </span>
          <div className="mt-2">
            <a
              href={inv.download_url}
              target="_blank"
              className="text-blue-600 underline"
            >
              Download
            </a>
          </div>

          {/* Editable metadata */}
          <div className="mt-4 space-y-3">
            {/* GRN Number */}
            <div>
              <input
                type="text"
                placeholder="Enter GRN Number"
                className="border p-2 w-full"
                value={
    editedInvoices[inv.invoice_id]?.grn_number ?? inv.grn_number ?? ""
  }
                disabled={!isEditing}
                onChange={(e) =>
                  setEditedInvoices((prev) => ({
                    ...prev,
                    [inv.invoice_id]: {
                      ...prev[inv.invoice_id],
                      isEditing: true,
                      grn_number: e.target.value,
                    },
                  }))
                }
              />
              {inv.grn_date && (
                <span className="text-xs text-gray-500 mt-1 block">
                  Added on:  {inv.grn_date}
                </span>
              )}
              {
                inv.grn_uploaded_by_email && (
                  <span className="text-xs text-gray-500 mt-1 block">
                    Uploaded by:{inv.grn_uploaded_by_email}
                  </span>
                )
              }
            </div>

            {/* Purchase Booking Number */}
            <div>
              <input
                type="text"
                placeholder="Enter Purchase Booking Number"
                className="border p-2 w-full"
                value={
    editedInvoices[inv.invoice_id]?.purchase_booking_number ?? inv.purchase_booking_number ?? ""
  }
                disabled={!isEditing}
                onChange={(e) =>
                  setEditedInvoices((prev) => ({
                    ...prev,
                    [inv.invoice_id]: {
                      ...prev[inv.invoice_id],
                      isEditing: true,
                      purchase_booking_number: e.target.value,
                    },
                  }))
                }
              />
              {inv.purchase_booking_date && (
                <span className="text-xs text-gray-500 mt-1 block">
                  Added on: {inv.purchase_booking_date}
                </span>
              )}
              {
                inv.purchase_booking_uploaded_by_email && (
                  <span className="text-xs text-gray-500 mt-1 block">
                    Uploaded by: {inv.purchase_booking_uploaded_by_email}
                  </span>
                )
              }
            </div>

            {/* Remarks */}
            <div>
              <textarea
                placeholder="Enter remarks"
                className="border p-2 w-full"
                value={
    editedInvoices[inv.invoice_id]?.remarks ?? inv.remarks ?? ""
  }
                disabled={!isEditing}
                onChange={(e) =>
                  setEditedInvoices((prev) => ({
                    ...prev,
                    [inv.invoice_id]: {
                      ...prev[inv.invoice_id],
                      isEditing: true,
                      remarks: e.target.value,
                    },
                  }))
                }
              />
            </div>
          </div>

          {/* Action buttons */}
          <div className="flex gap-2 mt-3">
            {!isEditing ? (
              <Button
                variant="outline"
                onClick={() =>
                  setEditedInvoices((prev) => ({
                    ...prev,
                    [inv.invoice_id]: {
                      ...prev[inv.invoice_id],
                      isEditing: true,
                    },
                  }))
                }
              >
                Edit
              </Button>
              
            ) : (
              <>
                <Button
                  onClick={async () => {
                    try {
                      const payload = {
                        grn_number: draft.grn_number ?? inv.grn_number,
                        purchase_booking_number:
                          draft.purchase_booking_number ??
                          inv.purchase_booking_number,
                        remarks: draft.remarks ?? inv.remarks,
                      };

                      const updated =
                        await ProcurementPoProcessingInvoiceService.updatePoInvoice(
                          inv.invoice_id,
                          payload
                        );

                      setInvoices((prev) =>
                        prev.map((i) =>
                          i.invoice_id === inv.invoice_id ? updated : i
                        )
                      );

                      setEditedInvoices((prev) => ({
                        ...prev,
                        [inv.invoice_id]: { isEditing: false },
                      }));

                      toast.success("Invoice updated successfully");
                    } catch (err) {
                      toast.error("Failed to update invoice");
                      console.error(err);
                    }
                  }}
                >
                  Save
                </Button>
                <Button
                  variant="destructive"
                  onClick={() =>
                    setEditedInvoices((prev) => ({
                      ...prev,
                      [inv.invoice_id]: { isEditing: false },
                    }))
                  }
                >
                  Cancel
                </Button>
              </>
            )}
          </div>
          <div className="flex gap-2 mt-3 pt-2 pb-2">
  <button
    className="bg-red-500 text-white py-1 px-3 pt-2 hover:bg-red-900"
    onClick={async () => {
      try {
        await ProcurementPoProcessingInvoiceService.deletePoInvoice(inv.invoice_id);

        // remove deleted invoice from local state
        setInvoices((prev) => prev.filter((i) => i.invoice_id !== inv.invoice_id));

        toast.success("Invoice deleted successfully");
      } catch (err) {
        console.error(err);
        toast.error("Failed to delete invoice");
      }
    }}
  >
    Delete Invoice
  </button>
</div>

        </div>
      );
    })}
  </div>
) : (
  <p className="mt-6 text-gray-500">No Invoice uploaded.</p>
)}



    </div>
  );
}