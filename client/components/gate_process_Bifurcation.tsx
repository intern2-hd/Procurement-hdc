"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectItem,
  SelectTrigger,
  SelectValue,
  SelectContent,
} from "@/components/ui/select";

import { GateEntryPointService } from "@/middleware/services/procurement/gateEntrypoint";
import { UsersService } from "@/middleware";
import { ProcurementPoProcessingInvoiceService } from "@/middleware/services/procurement/po_processing_invoice";

import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { InvoiceDialog } from "./ui/InvoiceUpload";

export default function GateEntryBifurcation({ entry }) {
  const [processType, setProcessType] = useState(entry?.process_type || "");

  // Vendor states
  const [vendors, setVendors] = useState([]);
  const [vendorSearch, setVendorSearch] = useState("");
  const [selectedVendor, setSelectedVendor] = useState("");

  // PO states
  const [poList, setPoList] = useState([]);
  const [poSearch, setPoSearch] = useState("");
  const [poLoading, setPoLoading] = useState(false);

  // Invoice states
  const [invoiceFile, setInvoiceFile] = useState<File | null>(null);
  const [invoiceUploading, setInvoiceUploading] = useState(false);
  const [invoiceData, setInvoiceData] = useState([]);
  const [deleteLoading, setDeleteLoading] = useState(null);

  // Free sample
  const [freeSampleRemarks, setFreeSampleRemarks] = useState("");

  // Submit loading
  const [submitLoading, setSubmitLoading] = useState(false);

  const [isLocked, setIsLocked] = useState(Boolean(entry?.process_type));
  const [isInvoiceDialogOpen, setIsInvoiceDialogOpen] = useState(false);



  const [form, setForm] = useState({
    document_remarks: entry?.document_remarks || "",
    po_number: entry?.po_number || "",
    remarks: entry?.remarks || "",
  });

  const updateField = (key, value) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  // FETCH VENDORS
  const fetchVendors = async () => {
    try {
      const res = await UsersService.getAllVendors();
      setVendors(res || []);
    } catch (err) {
      console.error("Vendor fetch error:", err);
    }
  };

  // FETCH POs
  const fetchPOs = async () => {
    try {
      setPoLoading(true);
      const res = await GateEntryPointService.openPoList();
      setPoList(res?.open_purchase_orders || []);
    } catch (err) {
      console.error("PO fetch error:", err);
    } finally {
      setPoLoading(false);
    }
  };

  // SEARCHED VENDORS
  const searchedVendors = vendors.filter((v) =>
    v.name?.toLowerCase().includes(vendorSearch.toLowerCase())
  );

  // FILTERED POs
  const filteredPO = poList.filter((p) => {
    if (p.party_name !== selectedVendor) return false;
    const s = poSearch.toLowerCase();
    return p.order_number.toLowerCase().includes(s);
  });

  // FETCH INVOICES
  const fetchInvoice = async (orderNumber) => {
    try {
      const list = await ProcurementPoProcessingInvoiceService.getPoInvoice(orderNumber);
      setInvoiceData(list || []);
    } catch {
      setInvoiceData([]);
    }
  };

  // INITIAL LOAD
  useEffect(() => {
    fetchVendors();
  }, []);

  // LOAD POS ON TYPE CHANGE
  useEffect(() => {
    if (processType === "purchase_goods" || processType === "job_work") {
      fetchPOs();
    }
  }, [processType]);

  // UPLOAD INVOICE
  const handleInvoiceUpload = async (file) => {
  if (!file || !form.po_number) {
    toast.error("Please select PO first.");
    return;
  }

  setInvoiceUploading(true);

  try {
    await ProcurementPoProcessingInvoiceService.uploadPoProcessingInvoice(
      form.po_number,
      file
    );

    toast.success("Invoice uploaded!");
    await fetchInvoice(form.po_number);
    setIsInvoiceDialogOpen(false);
  } catch (err) {
    toast.error("Failed to upload invoice.");
  } finally {
    setInvoiceUploading(false);
  }
};

  useEffect(()=>{
    if(entry?.po_number){
      fetchInvoice(entry.po_number);
    }
  },[entry]);

  // SUBMIT PROCESS
  const submitProcess = async () => {
    const payload = {
      process_type: processType,
      document_remarks: form.document_remarks,
      po_number: form.po_number,
      remarks:
        processType === "free_sample" ? freeSampleRemarks : form.remarks,
    };

    try {
      setSubmitLoading(true);
      await GateEntryPointService.updateGateEntry(entry.id, payload);
      toast.success("Process submitted");

     setTimeout(()=>{
      window.location.replace("/procurement/process");
     },1000);
    } catch {
      toast.error("Submit failed");
    } finally {
      setSubmitLoading(false);
    }
  };

  return (
    <div className="p-4 border rounded-xl bg-white dark:bg-gray-900 dark:text-gray-100 space-y-6 shadow max-w-2xl mx-auto">

      {/* HEADER */}
      <div className="bg-gray-50 dark:bg-gray-800 p-4 rounded-lg border dark:border-gray-700">
        <h2 className="text-lg font-semibold">Gate Entry Information</h2>

        <div className="grid grid-cols-2 gap-4 mt-3 text-sm">
          <p><strong>Entry No:</strong> {entry?.gate_entry_no}</p>
          <p><strong>Vendor:</strong> {entry?.vendor_name}</p>
          <p><strong>Packets:</strong> {entry?.no_of_packets}</p>
        </div>
      </div>

      {/* PROCESS TYPE */}
      <div className="space-y-2">
        <Label>Process Type</Label>
        <Select
  value={processType}
  disabled={isLocked}
  onValueChange={(value) => {
    setProcessType(value);
    setSelectedVendor("");
    updateField("po_number", "");
    setInvoiceData([]);
  }}
>

          <SelectTrigger className="dark:bg-gray-800 dark:border-gray-700">
            <SelectValue placeholder="Select process type" />
          </SelectTrigger>
          <SelectContent className="dark:bg-gray-800 dark:text-gray-100">
            <SelectItem value="document">Document</SelectItem>
            <SelectItem value="free_sample">Free Sample</SelectItem>
            <SelectItem value="purchase_goods">Purchase Goods</SelectItem>
            <SelectItem value="job_work">Job Work</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* DOCUMENT REMARKS */}
      {processType === "document" && (
        <div className="space-y-2">
          <Label>Document Remarks</Label>
          <Input
            value={form.document_remarks}
            onChange={(e) => updateField("document_remarks", e.target.value)}
            className="dark:bg-gray-800 dark:border-gray-700"
          />
        </div>
      )}

      {/* FREE SAMPLE REMARKS */}
      {processType === "free_sample" && (
        <div className="space-y-2">
          <Label>Received Owner Remarks</Label>
          <Input
            value={freeSampleRemarks}
            onChange={(e) => setFreeSampleRemarks(e.target.value)}
            className="dark:bg-gray-800 dark:border-gray-700"
            placeholder="Enter remarks..."
          />
        </div>
      )}

      {/* VENDOR SELECTION */}
      {(processType === "purchase_goods" || processType === "job_work") && (
        <div className="space-y-3">
          <Label>Select Vendor</Label>

          <Input
            placeholder="Search vendor..."
            value={vendorSearch}
            onChange={(e) => setVendorSearch(e.target.value)}
            className="dark:bg-gray-800 dark:border-gray-700"
          />

          <div className="border rounded-lg max-h-56 overflow-y-auto dark:border-gray-700">
            {searchedVendors.length === 0 ? (
              <p className="p-3 text-sm">No vendors found</p>
            ) : (
              searchedVendors.map((vendor) => (
                <div
  className={`p-3 cursor-pointer ${
    isLocked ? "opacity-50 cursor-not-allowed" : "hover:bg-gray-100 dark:hover:bg-gray-800"
  }`}
  onClick={() => {
    if (isLocked) return;
    setSelectedVendor(vendor.name);
    updateField("po_number", "");
    setInvoiceData([]);
    setVendorSearch("");
  }}
>

                  {vendor.name}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* PO LIST */}
      {selectedVendor && !form.po_number && (
        <div className="space-y-3">
          <Label>Select Purchase Order</Label>

          <Input
            placeholder="Search PO..."
            value={poSearch}
            onChange={(e) => setPoSearch(e.target.value)}
            className="dark:bg-gray-800 dark:border-gray-700"
          />

          <div className="border rounded-lg max-h-60 overflow-y-auto dark:border-gray-700">
            {poLoading ? (
              <p className="p-3">Loading PO...</p>
            ) : filteredPO.length === 0 ? (
              <p className="p-3">No PO found</p>
            ) : (
              filteredPO.map((po) => (
                <div
  className={`p-3 cursor-pointer ${
    isLocked ? "opacity-50 cursor-not-allowed" : "hover:bg-gray-100 dark:hover:bg-gray-800"
  }`}
  onClick={() => {
    if (isLocked) return;
    updateField("po_number", po.order_number);
    fetchInvoice(po.order_number);
  }}
>

                  <p className="font-semibold">{po.order_number}</p>
                  <p className="text-xs text-gray-500 dark:text-gray-400">
                    {po.party_name}
                  </p>
                  <p className="text-xs text-gray-500 dark:text-gray-400">
                    {po.item_name} — Qty: {po.balance_quantity}
                  </p>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* SELECTED PO */}
      {form.po_number && (
  <div className="p-3 rounded-md bg-gray-100 dark:bg-gray-800 flex justify-between items-center">
    <p>Selected PO: {form.po_number}</p>

    {isLocked ? (
      <Button variant="secondary" onClick={() => setIsLocked(false)}>
        Change
      </Button>
    ) : (
      <Button
        variant="destructive"
        onClick={() => {
          updateField("po_number", "");
          setInvoiceData([]);
        }}
      >
        Change
      </Button>
    )}
  </div>
)}


      {/* INVOICE UPLOAD */}
      {form.po_number && (
        <div className="space-y-3 p-4 border rounded-lg dark:border-gray-700 dark:bg-gray-800">
          <Label>Upload Invoice</Label>

          <Input
            type="file"
            accept="application/pdf,image/*"
            className="dark:bg-gray-900 dark:border-gray-700"
            onChange={(e) => setInvoiceFile(e.target.files?.[0] || null)}
          />

          <Button
  className="w-full"
  disabled={isLocked}
  onClick={() => setIsInvoiceDialogOpen(true)}
>
  Upload Invoice
</Button>

<InvoiceDialog
  open={isInvoiceDialogOpen}
  setOpen={setIsInvoiceDialogOpen}
  onUpload={handleInvoiceUpload}
/>


          {invoiceData.length > 0 && (
            <div className="mt-3 space-y-2">
              <p className="font-medium">Uploaded Invoices:</p>

              {invoiceData.map((inv) => (
                <div
                  key={inv.invoice_id}
                  className="flex justify-between items-center border dark:border-gray-700 p-2 rounded-md"
                >
                  <Button
                    variant="outline"
                    className="dark:border-gray-700 flex-1 mr-2"
                    onClick={() => window.open(inv.file_url, "_blank")}
                  >
                    {inv.file_name}
                  </Button>

                  <Button
                    variant="destructive"
                    disabled={isLocked || deleteLoading === inv.invoice_id}
                    onClick={async () => {
                      setDeleteLoading(inv.invoice_id);
                      try {
                        await ProcurementPoProcessingInvoiceService.deletePoInvoice(
                          inv.invoice_id
                        );
                        toast.success("Invoice deleted");
                        fetchInvoice(form.po_number);
                      } catch {
                        toast.error("Delete failed");
                      } finally {
                        setDeleteLoading(null);
                      }
                    }}
                  >
                    {deleteLoading === inv.invoice_id ? (
                      <Loader2 className="animate-spin w-4 h-4" />
                    ) : (
                      "Delete"
                    )}
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* SUBMIT */}
      <Button
        className="w-full"
        onClick={submitProcess}
        disabled={isLocked ||!processType || submitLoading}
      >
        {submitLoading ? (
          <Loader2 className="animate-spin w-4 h-4" />
        ) : (
          "Submit Process"
        )}
      </Button>
    </div>
  );
}
