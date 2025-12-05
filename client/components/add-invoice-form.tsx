"use client";

import { useEffect, useMemo, useState } from "react";
import { format } from "date-fns";
import { toast } from "sonner";
import { Button } from "./ui/button";
import { ProcurementPoProcessingInvoiceService } from "@/middleware/services/procurement/po_processing_invoice";
import { ProcurementPoProcessingInvoice } from "@/middleware/models/procurement/po_processing_invoice_service";
import { FaSpinner } from "react-icons/fa";
import { Product } from "@/middleware";
import { User } from "@/middleware/models/User";

interface InvoiceFormProps {
  allSkus: Array<Product>;
  allOwners: Array<User>;
  allVendors: Array<User>;
  poDetails: any;
  order_number: string;
  uploadedInvoiceFile: any;
}

export default function AddInvoiceForm({
  allSkus,
  allOwners,
  allVendors,
  poDetails,
  order_number,
  uploadedInvoiceFile,
}: InvoiceFormProps) {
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
  const [editedInvoices, setEditedInvoices] = useState<
    Record<string, ProcurementPoProcessingInvoice>
  >({});
  const [savingId, setSavingId] = useState<number | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  useEffect(() => {
    const fetchInvoices = async () => {
      try {
        const res = await ProcurementPoProcessingInvoiceService.getPoInvoice(
          order_number
        );
        setInvoices(res);
      } catch (err) {
        console.error("Failed to fetch invoices:", err);
      }
    };
    fetchInvoices();
  }, [order_number, uploadedInvoiceFile]);

  return (
    <div className="p-4 sm:p-6 text-gray-800 dark:text-gray-100">
      <h1 className="text-2xl font-bold mb-4 text-gray-800 dark:text-gray-100">
        PO Processing - {order_number}
      </h1>

      <div className="mb-3 text-sm sm:text-base">
        <strong>Vendor Name:</strong> {firstItem.party_name}
      </div>
      <div className="mb-4 text-sm sm:text-base">
        <strong>PO Number:</strong> {poDetails.mr_id}
      </div>

      {/* ✅ Responsive Table */}
      <div className="overflow-x-auto rounded-lg border border-gray-300 dark:border-gray-700">
        <table className="w-full text-sm sm:text-base">
          <thead className="bg-gray-100 text-gray-700 dark:text-gray-200">
            <tr>
              <th className="py-2 px-3 border dark:bg-gray-800">Item Name</th>
              <th className="py-2 px-3 border dark:bg-gray-800">Balance Qty</th>
              <th className="py-2 px-3 border dark:bg-gray-800">Ordered Qty</th>
              <th className="py-2 px-3 border dark:bg-gray-800">Date</th>
              <th className="py-2 px-3 border dark:bg-gray-800">Due On</th>
              <th className="py-2 px-3 border dark:bg-gray-800">OverDue</th>
              <th className="py-2 px-3 border dark:bg-gray-800">Is Open</th>
              <th className="py-2 px-3 border dark:bg-gray-800">Rate</th>
              <th className="py-2 px-3 border dark:bg-gray-800">Value</th>
            </tr>
          </thead>
          <tbody>
            {poDetails.po_items.map((item: any, index: number) => (
              <tr
                key={index}
                className="hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors text-gray-800 dark:text-gray-100"
              >
                <td className="py-2 px-3 border">{item.item_name}</td>
                <td className="py-2 px-3 border">{item.balance_quantity}</td>
                <td className="py-2 px-3 border">{item.ordered_quantity}</td>
                <td className="py-2 px-3 border">
                  {format(new Date(item.date), "yyyy-MM-dd")}
                </td>
                <td className="py-2 px-3 border">
                  {format(new Date(item.due_on), "yyyy-MM-dd")}
                </td>
                <td className="py-2 px-3 border">{item.overdue}</td>
                <td className="py-2 px-3 border">
                  {item.is_open ? "Yes" : "No"}
                </td>
                <td className="py-2 px-3 border">{item.rate}</td>
                <td className="py-2 px-3 border">{item.value}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {invoices && invoices.length > 0 ? (
        <div className="mt-6 space-y-4">
          <h2 className="text-lg font-bold text-gray-800 dark:text-gray-100">Invoice</h2>

          {invoices.map((inv) => {
            const draft = editedInvoices[inv.invoice_id] || {};
            const isEditing = draft.isEditing ?? false;
            const uploadedAt = inv.created_at
              ? new Date(inv.created_at).toUTCString()
              : "";

            return (
              <div
                key={inv.invoice_id}
                className="p-4 border rounded-lg bg-gray-50 dark:bg-gray-800 shadow-sm"
              >
                <strong>{inv.file_name}</strong> <br />
                <strong>Invoice Number:</strong> {inv.invoice_id}
                <br />
                <span className="text-sm text-gray-600 dark:text-gray-400 block mt-1">
                  Uploaded At: {uploadedAt}
                </span>
                <span className="text-sm text-gray-600 dark:text-gray-400 block">
                  Uploaded By: {inv.invoice_uploaded_by_email}
                </span>

                <div className="mt-2">
                  <a
                    href={inv.download_url}
                    target="_blank"
                    className="text-blue-600 dark:text-blue-400 underline"
                  >
                    Download
                  </a>
                </div>

                {/* Editable fields */}
                <div className="mt-4 space-y-3">
                  {/* GRN Number */}
                  <div>
                    <input
                      type="text"
                      placeholder="Enter GRN Number"
                      className="border p-2 w-full rounded"
                      value={
                        editedInvoices[inv.invoice_id]?.grn_number ??
                        inv.grn_number ??
                        ""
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
                      <span className="text-xs text-gray-500 dark:text-gray-400 block mt-1">
                        Added on: {new Date(inv.grn_date).toUTCString()}
                      </span>
                    )}
                    {inv.grn_uploaded_by_email && (
                      <span className="text-xs text-gray-500 dark:text-gray-400 block">
                        Uploaded by: {inv.grn_uploaded_by_email}
                      </span>
                    )}
                  </div>

                  {/* Purchase Booking Number */}
                  <div>
                    <input
                      type="text"
                      placeholder="Enter Purchase Booking Number"
                      className="border p-2 w-full rounded"
                      value={
                        editedInvoices[inv.invoice_id]?.purchase_booking_number ??
                        inv.purchase_booking_number ??
                        ""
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
                      <span className="text-xs text-gray-500 dark:text-gray-400 block mt-1">
                        Added on:{" "}
                        {new Date(inv.purchase_booking_date).toUTCString()}
                      </span>
                    )}
                    {inv.purchase_booking_uploaded_by_email && (
                      <span className="text-xs text-gray-500 dark:text-gray-400 block">
                        Uploaded by: {inv.purchase_booking_uploaded_by_email}
                      </span>
                    )}
                  </div>

                  {/* Remarks */}
                  <div>
                    <textarea
                      placeholder="Enter remarks"
                      className="border p-2 w-full rounded"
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
                {/* Action Buttons */}
                <div className="flex flex-wrap gap-2 mt-4">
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
                        disabled={savingId === inv.invoice_id}
                        onClick={async () => {
                          try {
                            setSavingId(inv.invoice_id);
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
                                payload,
                              );
                            setInvoices((prev) =>
                              prev.map((i) =>
                                i.invoice_id === inv.invoice_id ? updated : i,
                              ),
                            );
                            setEditedInvoices((prev) => ({
                              ...prev,
                              [inv.invoice_id]: { isEditing: false },
                            }));
                            toast.success("Invoice updated successfully");
                          } catch (err) {
                            toast.error("Failed to update invoice");
                          } finally {
                            setSavingId(null);
                          }
                        }}
                      >
                        {savingId === inv.invoice_id ? (
                          <FaSpinner className="animate-spin mr-2" />
                        ) : null}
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

                  {/* Delete */}
                  <Button
                    variant="destructive"
                    disabled={deletingId === inv.invoice_id}
                    onClick={async () => {
                      try {
                        setDeletingId(inv.invoice_id);
                        await ProcurementPoProcessingInvoiceService.deletePoInvoice(
                          inv.invoice_id,
                        );
                        setInvoices((prev) =>
                          prev.filter((i) => i.invoice_id !== inv.invoice_id),
                        );
                        toast.success("Invoice deleted successfully");
                      } catch (err) {
                        toast.error("Failed to delete invoice");
                      } finally {
                        setDeletingId(null);
                      }
                    }}
                  >
                    {deletingId === inv.invoice_id ? (
                      <FaSpinner className="animate-spin mr-2" />
                    ) : null}
                    Delete Invoice
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <p className="mt-6 text-gray-500 dark:text-gray-400 text-sm">No Invoice uploaded.</p>
      )}
    </div>
  );
}
