"use client";

import React, { useEffect, useMemo, useState, useRef } from "react";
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
import { Minus, Plus, Search, PlusCircle, X, Send, Loader2, Badge, Factory } from "lucide-react";
import { useVirtualizer } from "@tanstack/react-virtual";
import {
  Command,
  CommandInput,
  CommandItem,
  CommandList,
  CommandEmpty,
} from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Check, ChevronsUpDown } from "lucide-react";
import { cn } from "@/lib/utils";

// Assuming these imports are correct based on your file structure
import { TicketServices } from "@/middleware/services/project-house/ticketServices";
import { User } from "@/middleware/models/User";
import { Product } from "@/middleware";
import { ManufacturingPlanService } from "@/middleware/services/mfg_plan/mfg_plan_services";
import { useQuery } from "@tanstack/react-query";
import { DialogDescription } from "@radix-ui/react-dialog";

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

const Locations = [
  { label: "Ahmedabad", value: "Ahmedabad" },
  { label: "Delhi", value: "Delhi" },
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
  location: z.string().min(1, "Location is required"),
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
  const [selectedNewSkuId, setSelectedNewSkuId] = useState<string>("");
  const [search, setSearch] = useState("");
  const [popoverOpen, setPopoverOpen] = useState(false);
  const parentRef = useRef<HTMLDivElement>(null);

  const form = useForm<HeaderFormValues & { ticket_type: string }>({
    resolver: zodResolver(HeaderSchema),
    defaultValues: {
      owner_id: 0,
      project_name: "",
      deadline_date: "",
      Assigned_department: "",
      location: "Ahmedabad",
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
      setSelectedNewSkuId("");
      form.reset({
        owner_id: 0,
        project_name: "",
        deadline_date: "",
        Assigned_department: "",
        location: "Ahmedabad",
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

  const productOptions = useMemo(() => {
    const existingIds = new Set(skuLineItems.map((item) => item.sku_id));
    return allProducts
      .filter((p) => !existingIds.has(p.id))
      .map((p) => ({
        label: `${p.sku} - ${p.name || ""}`,
        value: String(p.id),
      }));
  }, [allProducts, skuLineItems]);

const [isSyncDialogOpen, setIsSyncDialogOpen] = useState(false);
const [selectedPlanId, setSelectedPlanId] = useState("");
const [newPlanName, setNewPlanName] = useState("");
const [isSyncing, setIsSyncing] = useState(false);

// Fetch Open Plans (reuse your existing query logic)
const { data: openPlans = [] } = useQuery({
    queryKey: ["open-mfg-plans"],
    queryFn: () => ManufacturingPlanService.listOpenPlans().then(res => res.filter((p: any) => p.status !== "Closed")),
    enabled: open // Only fetch when the main modal is open
});


const handleBatchPlanSync = async () => {
    if (!selectedPlanId && !newPlanName) {
        return toast.error("Please select a plan or enter a new plan name");
    }

    setIsSyncing(true);
    try {
        const payload = {
            plan_name: newPlanName,
            plan_month: new Date().getMonth() + 1,
            plan_year: new Date().getFullYear(),
            items: skuLineItems.map(item => ({
                sku_id: item.sku_id,
                qty: item.qty,
                remark: `Synced from Pendency Batch: ${form.getValues("project_name")}`
            }))
        };

        if (!selectedPlanId) {
            // Create New
            await ManufacturingPlanService.createPlan(payload);
            toast.success("New Manufacturing Plan created and synced");
        } else {
            // Update Existing
            await ManufacturingPlanService.updatePlanItems(Number(selectedPlanId), payload);
            toast.success("Items added to existing Manufacturing Plan");
        }

        setIsSyncDialogOpen(false);
    } catch (error) {
        toast.error("Failed to sync with Manufacturing Plan");
    } finally {
        setIsSyncing(false);
    }

};
  const filteredOptions = useMemo(() => {
    if (!search) return productOptions;
    return productOptions.filter((opt) =>
      opt.label.toLowerCase().includes(search.toLowerCase()),
    );
  }, [search, productOptions]);

  // 2. Setup the virtualizer for the dropdown
  const rowVirtualizer = useVirtualizer({
    count: filteredOptions.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => 35, // average height of a list item
    overscan: 5,
  });

  const getSkuLabel = (id: number) => {
    const sku = allProducts.find((s) => s.id === id);
    return sku
      ? `${sku.sku}${sku.unit_of_measure ? ` (${sku.unit_of_measure})` : ""}`
      : `Unknown SKU #${id}`;
  };

  const validSkus = useMemo(() => {
    return skuLineItems.filter((s) => s.sku_id > 0 && s.qty > 0);
  }, [skuLineItems]);

  const addNewSku = () => {
    if (!selectedNewSkuId) return;
    const productId = Number(selectedNewSkuId);

    // Check if already exists (secondary safety)
    if (skuLineItems.find((item) => item.sku_id === productId)) {
      toast.error("SKU already added to list");
      return;
    }

    setSkuLineItems((prev) => [...prev, { sku_id: productId, qty: 1 }]);
    setSelectedNewSkuId(""); // Clear selection after adding
    toast.success("SKU added to list");
  };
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
      // 🚀 ATOMIC PAYLOAD: Sending plan info along with the ticket
      mfg_plan_id: selectedPlanId ? Number(selectedPlanId) : null,
      new_mfg_plan_name: !selectedPlanId ? newPlanName : null,
    };

      await TicketServices.createAtomicPendencyTicket(payload);

     toast.success(`✅ Batch ${ticketType} Ticket & Mfg Plan Synced!`);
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

                {/* 5. Location */}
                <div>
                  <Label htmlFor="location">Location *</Label>
                  <Controller
                    name="location"
                    control={form.control}
                    render={({ field }) => (
                      <Combobox
                        options={Locations}
                        value={field.value || ""}
                        onChange={field.onChange}
                        placeholder="Select Location"
                      />
                    )}
                  />
                  {form.formState.errors.location && (
                    <p className="text-red-500 text-xs mt-1">
                      {form.formState.errors.location.message}
                    </p>
                  )}
                </div>

                {/* 6. Remarks */}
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
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h3 className="text-lg font-medium">SKUs to Request</h3>
                  <p className="text-sm text-gray-500">
                    {skuLineItems.length} SKU(s) included.
                  </p>
                </div>

                {/* --- ADD NEW SKU UI --- */}
                <div className="flex items-end gap-2 p-3 bg-blue-50/50 rounded-lg border border-blue-100">
                  <div className="flex flex-col gap-1">
                    <Label className="text-xs font-bold text-blue-700">
                      Add Additional SKU
                    </Label>

                    <Popover open={popoverOpen} onOpenChange={setPopoverOpen}>
                      <PopoverTrigger asChild>
                        <Button
                          variant="outline"
                          role="combobox"
                          className="w-[250px] justify-between bg-white"
                        >
                          {selectedNewSkuId
                            ? productOptions.find(
                                (p) => p.value === selectedNewSkuId,
                              )?.label
                            : "Search SKU..."}
                          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                        </Button>
                      </PopoverTrigger>
                      <PopoverContent className="w-[300px] p-0">
                        <Command shouldFilter={false}>
                          {" "}
                          {/* Disable internal filtering to use our virtualized list */}
                          <CommandInput
                            placeholder="Search SKU code..."
                            value={search}
                            onValueChange={setSearch}
                          />
                          <CommandEmpty>No SKU found.</CommandEmpty>
                          <div
                            ref={parentRef}
                            className="max-h-[300px] overflow-auto p-1"
                          >
                            <div
                              style={{
                                height: `${rowVirtualizer.getTotalSize()}px`,
                                width: "100%",
                                position: "relative",
                              }}
                            >
                              {rowVirtualizer
                                .getVirtualItems()
                                .map((virtualRow) => {
                                  const opt = filteredOptions[virtualRow.index];
                                  return (
                                    <CommandItem
                                      key={opt.value}
                                      style={{
                                        position: "absolute",
                                        top: 0,
                                        left: 0,
                                        width: "100%",
                                        height: `${virtualRow.size}px`,
                                        transform: `translateY(${virtualRow.start}px)`,
                                      }}
                                      onSelect={() => {
                                        setSelectedNewSkuId(opt.value);
                                        setPopoverOpen(false);
                                      }}
                                    >
                                      <Check
                                        className={cn(
                                          "mr-2 h-4 w-4",
                                          selectedNewSkuId === opt.value
                                            ? "opacity-100"
                                            : "opacity-0",
                                        )}
                                      />
                                      {opt.label}
                                    </CommandItem>
                                  );
                                })}
                            </div>
                          </div>
                        </Command>
                      </PopoverContent>
                    </Popover>
                  </div>
                  <Button
                    type="button"
                    onClick={addNewSku}
                    disabled={!selectedNewSkuId}
                    className="bg-blue-600 hover:bg-blue-700 h-10"
                  >
                    <PlusCircle className="h-4 w-4 mr-2" /> Add
                  </Button>
                </div>
              </div>

              <div className="space-y-3">
                {skuLineItems.length === 0 ? (
                  <p className="text-center text-gray-500 italic p-4 border rounded-md">
                    No SKUs selected for this batch ticket.
                  </p>
                ) : (
                  skuLineItems.map((item, index) => {
                    // Use findIndex only for update/remove operations based on key
                    const initialItem = initialSkus.find(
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
                          <p className="text-xs text-muted-foreground">
                            {initialItem
                              ? `Initial Gap Qty: ${Math.floor(initialItem.qty)}`
                              : "Manually Added SKU"}
                          </p>
                        </div>

                        {/* Quantity Controls (Editable) */}
                        <div className="flex items-center gap-2">
                          <Button
                            size="icon"
                            variant="outline"
                            className="h-8 w-8"
                            onClick={() =>
                              updateSkuQty(index, Math.max(1, item.qty - 1))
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
                              updateSkuQty(index, Number.isNaN(num) ? 0 : num);
                            }}
                            onBlur={(e) => {
                              const num = Number(e.target.value);
                              updateSkuQty(
                                index,
                                num < 1 || Number.isNaN(num) ? 1 : num,
                              );
                            }}
                            className="w-16 text-center"
                          />

                          <Button
                            size="icon"
                            variant="outline"
                            className="h-8 w-8"
                            onClick={() => updateSkuQty(index, item.qty + 1)}
                            type="button"
                          >
                            <Plus className="h-4 w-4" />
                          </Button>
                        </div>

                        {/* Remove Button */}
                        <Button
                          variant="destructive"
                          size="sm"
                          onClick={() => removeSku(index)}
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

            {/* 🏗️ MANUFACTURING PIPELINE CONFIGURATION */}
<div className="p-5 bg-indigo-50/50 border-2 border-indigo-100 rounded-[2rem] space-y-4 mb-6 shadow-sm">
  <div className="flex items-center justify-between">
    <div className="flex items-center gap-3">
      <div className="h-8 w-8 bg-indigo-600 rounded-xl flex items-center justify-center shadow-lg shadow-indigo-200">
        <Factory size={16} className="text-white" />
      </div>
      <div>
        <h4 className="text-[11px] font-black uppercase text-indigo-900 tracking-widest leading-none">
          Manufacturing Sync
        </h4>
        <p className="text-[9px] font-bold text-indigo-400 uppercase mt-1">
          Atomic Production Mapping
        </p>
      </div>
    </div>
    {/* Optional: Add a "Skip" indicator if user doesn't want production sync */}
    <Badge className="bg-indigo-100 text-indigo-700 border-none text-[8px] font-black uppercase px-2 py-1">
      Automatic Linking
    </Badge>
  </div>

  <div className="grid grid-cols-1 gap-3">
    <div className="space-y-1.5">
      <Label className="text-[10px] font-black uppercase text-slate-400 ml-1">Destination Plan</Label>
      <select 
        className="w-full h-11 rounded-xl border-none bg-white px-4 font-bold text-xs shadow-sm focus:ring-2 focus:ring-indigo-500 outline-none transition-all"
        value={selectedPlanId} 
        onChange={(e) => {
          setSelectedPlanId(e.target.value);
          if (e.target.value) setNewPlanName(""); 
        }}
      >
        <option value="">+ Create New Manufacturing Plan</option>
        {openPlans.map((p: any) => (
          <option key={p.id} value={p.id}>
             ID: {p.id} | {p.plan_name}
          </option>
        ))}
      </select>
    </div>

    {/* New Plan Name Input */}
    {!selectedPlanId && (
      <div className="space-y-1.5 animate-in fade-in slide-in-from-top-2 duration-300">
        <Label className="text-[10px] font-black uppercase text-slate-400 ml-1">New Plan Name</Label>
        <Input 
          placeholder="e.g. Batch #402 - Summer Line" 
          value={newPlanName} 
          onChange={(e) => setNewPlanName(e.target.value)}
          className="h-11 rounded-xl border-none shadow-sm font-bold text-slate-700 bg-white focus:ring-2 focus:ring-indigo-500"
        />
      </div>
    )}
  </div>
</div>


          </div>

          {/* sync manufacturing plan dialog .../// */}

         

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
