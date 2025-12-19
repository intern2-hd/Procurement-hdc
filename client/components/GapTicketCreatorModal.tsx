"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogHeader,
  DialogFooter,
} from "@/components/ui/dialog";
import { Combobox } from "@/components/ui/combobox";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Minus, Plus, X } from "lucide-react";

// Assuming these imports are correct based on your file structure
import { TicketServices } from "@/middleware/services/project-house/ticketServices";
import { User } from "@/middleware/models/User";
import { Product } from "@/middleware";

// --- 1. TYPES AND SCHEMA ---

interface SkuQty {
  sku_id: number;
  qty: number; // This is the Gap Quantity
}

interface GapTicketCreatorModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess: () => void;
  initialSkus: SkuQty[];
  allUsers: User[];
  allProducts: Product[];
  ticketType: "Pendency" | "Inventory";
}

const DepartmentsTypes = [
  { label: "Sales", value: "Sales" },
  { label: "collection", value: "collection" },
  { label: "WH-Inventory", value: "WH-Inventory" },
  { label: "WH-Packaging", value: "WH-Packaging" },
  { label: "Production", value: "Production" },
  { label: "procurement", value: "procurement" },
];

const TICKET_TYPES = [
  { label: "Pendency", value: "Pendency" },
  // Only one option for fixed field
  { label: "Inventory", value: "Inventory" },
];

// 💡 FINAL FIX: Define Zod schema object separately, and DO NOT include ticket_type
// in the schema, but include it in the DefaultValues of the form.
const HeaderSchema = z.object({
  owner_id: z.coerce.number().min(1, "Owner is required"),
  project_name: z.string().min(3, "Project Name is required"),
  deadline_date: z.string().min(1, "Deadline is required"),
  remarks: z.string().optional(),
  Assigned_department: z.string().min(1, "Department is required"),
  // ticket_type field is NOT in schema as it's fixed, but we add it to defaults below
  ticket_type: z.string().min(1),
});

type HeaderFormValues = z.infer<typeof HeaderSchema>;

// --- 2. MAIN COMPONENT ---

export default function GapTicketCreatorModal({
  open,
  onClose,
  onSuccess,
  initialSkus,
  allUsers,
  allProducts,
  ticketType,
}: GapTicketCreatorModalProps) {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [skuLineItems, setSkuLineItems] = useState<SkuQty[]>([]);
  const [serverError, setServerError] = useState<string | null>(null);

  // NOTE: We extend the HeaderFormValues interface locally for form management,
  // but the schema only validates the required fields.
  const form = useForm<HeaderFormValues & { ticket_type: string }>({
    resolver: zodResolver(HeaderSchema),
    defaultValues: {
      owner_id: 0,
      project_name: "",
      deadline_date: "",
      Assigned_department: "",
      remarks: "",
      // 💡 FIX 1: Add ticket_type to default values for Controller binding
      ticket_type: ticketType,
    },
  });

  // Sync Data on Modal Open
  useEffect(() => {
    if (open) {
      setSkuLineItems(initialSkus.map((s) => ({ ...s })));
      setServerError(null);
      form.reset({
        owner_id: 0,
        project_name: "",
        deadline_date: "",
        Assigned_department: "",
        remarks: "",
        ticket_type: ticketType, // 💡 Ensure reset sets the fixed value
      });
    }
  }, [open, initialSkus, form]);

  // Lookups
  const ownerOptions = useMemo(
    () =>
      allUsers
        .filter((u) => u.name || u.email)
        .map((u) => ({
          label: u.name || u.email,
          value: String(u.id),
        })),
    [allUsers],
  );

  const getSkuLabel = (id: number) => {
    const sku = allProducts.find((s) => s.id === id);
    return sku
      ? `${sku.sku}${sku.unit_of_measure ? ` (${sku.unit_of_measure})` : ""}`
      : `Unknown SKU #${id}`;
  };

  const validSkus = useMemo(() => {
    return skuLineItems.filter((s) => s.sku_id > 0 && s.qty > 0);
  }, [skuLineItems]);

  // --- SKU QUANTITY HANDLERS (Simple) ---
  const updateSkuQty = (index: number, newQty: number) => {
    const updated = [...skuLineItems];
    // Ensure index is valid before updating
    if (index >= 0 && index < updated.length) {
      updated[index] = { ...updated[index], qty: newQty };
      setSkuLineItems(updated);
    }
  };

  const removeSku = (index: number) => {
    setSkuLineItems(skuLineItems.filter((_, i) => i !== index));
  };

  // --- SUBMISSION HANDLER (Atomic Call) ---
  const handleAtomicSubmit = async (
    data: HeaderFormValues & { ticket_type: string },
  ) => {
    if (validSkus.length === 0) {
      toast.error("No valid SKUs remaining to submit a ticket.");
      return;
    }

    setIsSubmitting(true);
    setServerError(null); // Clear previous errors

    const { ticket_type, ...headerData } = data;

    try {
      const payload = {
        ticketHeader: { ...headerData, ticket_type: ticket_type },
        skuLineItems: validSkus,
      };

      await TicketServices.createAtomicPendencyTicket(payload);

      toast.success(`✅ Batch ${ticketType} Ticket Created!`);
      form.reset();
      onClose();
      onSuccess();
    } catch (err: any) {
      console.error("Atomic Ticket Creation Failed:", err);

      // ⭐ NEW: Extract structured error data
      const backendData = err?.response?.data || err?.body || null;

      if (backendData?.data?.invalid_skus) {
        // Pass the data object as a string so our renderer can parse it
        setServerError(JSON.stringify(backendData.data));
      } else {
        const msg =
          backendData?.message ||
          "❌ Failed to create ticket. Server error occurred.";
        setServerError(msg);
        toast.error(msg);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose();
      }}
    >
      <DialogContent className="max-w-4xl max-h-[90vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="text-xl font-semibold text-red-600">
            Raise Batch {ticketType} Ticket (Gap Qty)
          </DialogTitle>
        </DialogHeader>
        {/* ⭐ NEW: Error Feedback Block */}
        {serverError && (
          <div className="mx-6 mt-4 p-3 bg-red-50 border border-red-200 text-red-700 rounded-md">
            {(() => {
              try {
                const parsed = JSON.parse(serverError);
                if (parsed.invalid_skus) {
                  return (
                    <div className="text-sm">
                      <p className="font-bold mb-2">{parsed.message}</p>
                      <ul className="space-y-1 max-h-40 overflow-y-auto">
                        {parsed.invalid_skus.map((err: any, idx: number) => (
                          <li
                            key={idx}
                            className="bg-white p-2 rounded border border-red-100 flex flex-col"
                          >
                            <span className="font-semibold text-red-800">
                              {err.sku}
                            </span>
                            <span className="text-xs text-red-600">
                              {(err.reasons || err["missing fields"])?.join(", ")}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  );
                }
              } catch (e) {
                return <p className="text-sm font-medium">{serverError}</p>;
              }
            })()}
          </div>
        )}

        <form
          onSubmit={form.handleSubmit(handleAtomicSubmit)}
          className="flex flex-col flex-grow overflow-y-hidden"
        >
          <div className="flex-grow overflow-y-auto pr-4 space-y-6">
            {/* --- SECTION A: TICKET HEADER FIELDS --- */}
            <div className="border-b pb-4 space-y-4">
              <h3 className="text-lg font-medium">
                Ticket Details (Type: {ticketType})
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {/* 💡 FIXED FIELD: Ticket Type (Disabled/Fixed) */}
                <div>
                  <Label htmlFor="ticket_type">Ticket Type *</Label>
                  <Controller
                    // 💡 FIX 2: Bind to the "ticket_type" field in the form data
                    name="ticket_type"
                    control={form.control}
                    render={({ field }) => (
                      <Combobox
                        options={TICKET_TYPES}
                        value={field.value} // Read the fixed value
                        onChange={() => {}} // Disabled action
                        placeholder="Pendency"
                        disabled={true} // Crucial: Disable editing
                        className="bg-gray-100 cursor-not-allowed"
                      />
                    )}
                  />
                </div>

                {/* 1. Owner */}
                <div>
                  <Label htmlFor="owner_id">Owner *</Label>
                  <Controller
                    name="owner_id"
                    control={form.control}
                    render={({ field }) => (
                      <Combobox
                        options={ownerOptions}
                        value={String(field.value || "")}
                        onChange={(val: string) => field.onChange(Number(val))}
                        placeholder="Select Owner"
                      />
                    )}
                  />
                  {form.formState.errors.owner_id && (
                    <p className="text-red-500 text-xs mt-1">
                      {form.formState.errors.owner_id.message}
                    </p>
                  )}
                </div>

                {/* 2. Project Name */}
                <div>
                  <Label htmlFor="project_name">Project Name *</Label>
                  <Input
                    id="project_name"
                    type="text"
                    {...form.register("project_name")}
                  />
                  {form.formState.errors.project_name && (
                    <p className="text-red-500 text-xs mt-1">
                      {form.formState.errors.project_name.message}
                    </p>
                  )}
                </div>

                {/* 3. Deadline */}
                <div>
                  <Label htmlFor="deadline_date">Deadline *</Label>
                  <Input
                    id="deadline_date"
                    type="date"
                    {...form.register("deadline_date")}
                  />
                  {form.formState.errors.deadline_date && (
                    <p className="text-red-500 text-xs mt-1">
                      {form.formState.errors.deadline_date.message}
                    </p>
                  )}
                </div>

                {/* 4. Department */}
                <div>
                  <Label htmlFor="assigned_department">Assign Department *</Label>
                  <Controller
                    name="Assigned_department"
                    control={form.control}
                    render={({ field }) => (
                      <Combobox
                        options={DepartmentsTypes}
                        value={field.value || ""}
                        onChange={field.onChange}
                        placeholder="Select Department"
                      />
                    )}
                  />
                  {form.formState.errors.Assigned_department && (
                    <p className="text-red-500 text-xs mt-1">
                      {form.formState.errors.Assigned_department.message}
                    </p>
                  )}
                </div>

                {/* 5. Remarks */}
                <div className="sm:col-span-2 lg:col-span-1">
                  <Label htmlFor="remarks">Remarks</Label>
                  <textarea
                    id="remarks"
                    rows={2}
                    className="w-full border border-gray-300 rounded p-2 text-sm focus:ring-blue-500 focus:border-blue-500"
                    {...form.register("remarks")}
                  />
                </div>
              </div>
            </div>

            {/* --- SECTION B: SIMPLIFIED SKU LIST --- */}
            <div className="pt-4">
              <h3 className="text-lg font-medium mb-2">SKUs to Request</h3>

              <p className="text-sm text-gray-500 mb-4">
                {skuLineItems.length} SKU(s) included. Adjust quantities or remove
                entire SKUs as needed.
              </p>

              <div className="space-y-3">
                {skuLineItems.length === 0 ? (
                  <p className="text-center text-gray-500 italic p-4 border rounded-md">
                    No SKUs selected for this batch ticket.
                  </p>
                ) : (
                  validSkus.map((item, index) => {
                    // Use findIndex only for update/remove operations based on key
                    const originalIndex = skuLineItems.findIndex(
                      (s) => s.sku_id === item.sku_id,
                    );

                    return (
                      <div
                        key={item.sku_id}
                        className="flex items-center gap-3 p-3 rounded-md border bg-muted transition"
                      >
                        <div className="flex-1 min-w-0">
                          <Label className="font-semibold truncate text-base">
                            {getSkuLabel(item.sku_id)}
                          </Label>
                          <p className="text-xs text-red-600">
                            Initial Gap Qty:{" "}
                            {Math.floor(
                              initialSkus.find((s) => s.sku_id === item.sku_id)
                                ?.qty || 0,
                            )}
                          </p>
                        </div>

                        {/* Quantity Controls (Editable) */}
                        <div className="flex items-center gap-2">
                          <Button
                            size="icon"
                            variant="outline"
                            className="h-8 w-8"
                            onClick={() =>
                              updateSkuQty(originalIndex, Math.max(1, item.qty - 1))
                            }
                            type="button"
                          >
                            <Minus className="h-4 w-4" />
                          </Button>

                          <Input
                            type="number"
                            min={1}
                            value={item.qty === 0 ? "" : item.qty}
                            onChange={(e) => {
                              const num = Number(e.target.value);
                              updateSkuQty(
                                originalIndex,
                                Number.isNaN(num) ? 0 : num,
                              );
                            }}
                            onBlur={(e) => {
                              const num = Number(e.target.value);
                              updateSkuQty(
                                originalIndex,
                                num < 1 || Number.isNaN(num) ? 1 : num,
                              );
                            }}
                            className="w-16 text-center"
                          />

                          <Button
                            size="icon"
                            variant="outline"
                            className="h-8 w-8"
                            onClick={() =>
                              updateSkuQty(originalIndex, item.qty + 1)
                            }
                            type="button"
                          >
                            <Plus className="h-4 w-4" />
                          </Button>
                        </div>

                        {/* Remove Button */}
                        <Button
                          variant="destructive"
                          size="sm"
                          onClick={() => removeSku(originalIndex)}
                          type="button"
                        >
                          <X className="h-4 w-4 mr-1" /> Remove
                        </Button>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>

          {/* --- DIALOG FOOTER --- */}
          <DialogFooter className="mt-4 pt-4 flex-shrink-0">
            <Button variant="outline" onClick={onClose} type="button">
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting || validSkus.length === 0}>
              {isSubmitting ? "Submitting..." : "Submit Batch Ticket"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
