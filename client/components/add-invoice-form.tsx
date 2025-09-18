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
import { differenceInDays } from "date-fns";
import { FaSpinner } from "react-icons/fa";
import { Textarea } from "./ui/textarea";
import { Product } from "@/middleware";
import { User } from "@/middleware/models/User";

import { format } from "date-fns";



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

  return (
    <div className="p-6">
      <h1 className="text-2xl font-bold mb-4">PO Processing - {order_number}</h1>

      <div className="mb-4">
        <strong>Vendor Name:</strong> {firstItem.party_name}
      </div>

      <div className="mb-4">
        <strong>PO Number :</strong> {poDetails.mr_id}
      </div>

      {uploadedInvoiceFile && (
        <div className="mt-4 p-4 border rounded bg-gray-50">
          <strong>Uploaded Invoice:</strong>
          <p>{uploadedInvoiceFile.name}</p>
        </div>
      )}

      <table className="w-full border border-gray-300 rounded-lg">
        <thead className="bg--100">
          <tr>
            <th className="py-2 px-4 border">Item Name</th>
            <th className="py-2 px-4 border">Balance Quantity</th>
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
    </div>
  );
}