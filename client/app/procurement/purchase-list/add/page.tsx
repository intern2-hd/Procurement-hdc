"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useForm, useFieldArray } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { PurchaseListService, ProductsService } from "@/middleware";
import { withAuth } from "@/components/auth/withAuth";
import { useProcurementDropdownStore } from "@/stores/dropdownStore";
import { MRTypeService } from "@/middleware/services/procurement/MRTypeService";
import { MRDepartmentService } from "@/middleware/services/procurement/MRDepartmentService";
import { MRReasonService } from "@/middleware/services/procurement/MRReasonService";
import { MRLocationService } from "@/middleware/services/procurement/MRLocationService";
import { fetchIfEmpty } from "@/middleware/functions/fetchIfEmpty";
import { toast } from "sonner";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Combobox } from "@/components/ui/combobox";
import { OptimizedCombobox } from "@/components/ui/optimized-combobox";
import {
  Plus,
  Trash2,
  Loader2,
  ArrowLeft,
  CheckCircle,
  ShoppingBag,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

const purchaseListSchema = z.object({
  title: z.string().min(1, "Title is required"),
  type: z.string().min(1, "Type is required"),
  reason: z.string().min(1, "Reason is required"),
  location: z.string().min(1, "Location is required"),
  department: z.string().min(1, "Department is required"),
  deadline: z.string().min(1, "Deadline is required"),
  remarks: z.string().optional(),
  items: z
    .array(
      z.object({
        sku: z.string().min(1, "SKU is required"),
        qty: z.coerce.number().min(0.01, "Quantity must be positive"),
        uom: z.string().optional(),
      }),
    )
    .min(1, "At least one item is required")
    .superRefine((items, ctx) => {
      const skus = items.map((i) => i.sku).filter(Boolean);
      const uniqueSkus = new Set(skus);
      if (uniqueSkus.size !== skus.length) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Duplicate SKUs are not allowed",
          path: [],
        });
      }
    }),
});

type PurchaseListFormValues = z.infer<typeof purchaseListSchema>;

function AddPurchaseListPage() {
  const router = useRouter();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isFetchingDropdowns, setIsFetchingDropdowns] = useState(true);
  const [selectedPreviewImage, setSelectedPreviewImage] = useState<string | null>(
    null,
  );

  const {
    globalMRType,
    globalMRDepartment,
    globalMRReason,
    globalMRLocation,
    globalSkus,
    setDropdowns,
  } = useProcurementDropdownStore();

  const form = useForm<PurchaseListFormValues>({
    resolver: zodResolver(purchaseListSchema),
    defaultValues: {
      title: "",
      deadline: "",
      remarks: "",
      items: [{ sku: "", qty: 1, uom: "" }],
    },
  });

  const { fields, append, remove } = useFieldArray({
    control: form.control,
    name: "items",
  });

  useEffect(() => {
    const loadData = async () => {
      setIsFetchingDropdowns(true);
      try {
        const [types, depts, reasons, locs, skus] = await Promise.all([
          fetchIfEmpty(globalMRType, MRTypeService.getAllMRTypes),
          fetchIfEmpty(globalMRDepartment, MRDepartmentService.getAllMRDepartments),
          fetchIfEmpty(globalMRReason, MRReasonService.getAllMRReasons),
          fetchIfEmpty(globalMRLocation, MRLocationService.getAllMRLocations),
          fetchIfEmpty(globalSkus, ProductsService.getAllProducts),
        ]);

        setDropdowns({
          globalMRType: types,
          globalMRDepartment: depts,
          globalMRReason: reasons,
          globalMRLocation: locs,
          globalSkus: skus,
        });
      } catch (error) {
        console.error(error);
        toast.error("Failed to load dropdown data");
      } finally {
        setIsFetchingDropdowns(false);
      }
    };
    loadData();
  }, []);

  const skuOptions = useMemo(
    () => globalSkus.map((s) => ({ label: `${s.sku} - ${s.name}`, value: s.sku })),
    [globalSkus],
  );

  const skuToUom = useMemo(() => {
    const map: Record<string, string> = {};
    globalSkus.forEach((s) => {
      map[s.sku] = s.unit_of_measure || "N/A";
    });
    return map;
  }, [globalSkus]);

  const skuToImage = useMemo(() => {
    const map: Record<string, string> = {};
    globalSkus.forEach((s) => {
      if (s.image_url) map[s.sku] = s.image_url;
    });
    return map;
  }, [globalSkus]);

  // Efficient duplicate check
  const duplicateSkus = useMemo(() => {
    const items = form.watch("items") || [];
    const skus = items.map((i) => i.sku).filter(Boolean);
    const seen = new Set();
    const duplicates = new Set();
    skus.forEach((sku) => {
      if (seen.has(sku)) duplicates.add(sku);
      seen.add(sku);
    });
    return duplicates;
  }, [form.watch("items")]);

  async function onSubmit(values: PurchaseListFormValues) {
    setIsSubmitting(true);
    try {
      await PurchaseListService.createList(values);
      toast.success("Purchase list created successfully!");
      router.push("/procurement/purchase-list");
    } catch (error) {
      toast.error("Failed to create purchase list");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="p-6 max-w-6xl mx-auto bg-background min-h-screen text-foreground transition-colors duration-300">
      <div className="flex items-center gap-4 mb-6">
        <Button
          variant="ghost"
          size="icon"
          onClick={() => router.back()}
          className="rounded-full"
        >
          <ArrowLeft className="h-5 w-5" />
        </Button>
        <div>
          <h1 className="text-3xl font-bold tracking-tight">
            Create Purchase List
          </h1>
          <p className="text-muted-foreground mt-1">
            Fill in the details to request new items.
          </p>
        </div>
      </div>

      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4 bg-card text-card-foreground p-6 rounded-2xl shadow-sm border transition-colors">
            <FormField
              control={form.control}
              name="title"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="required">List Title</FormLabel>
                  <Input
                    {...field}
                    placeholder="e.g. Weekly Raw Material Purchase"
                    className="bg-background"
                  />
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="type"
              render={({ field }) => (
                <FormItem>
                  <div className="flex items-center justify-between">
                    <FormLabel className="required">Type</FormLabel>
                    {isFetchingDropdowns && (
                      <Loader2 className="h-3 w-3 animate-spin text-muted-foreground" />
                    )}
                  </div>
                  <Combobox
                    options={globalMRType.map((t) => ({
                      label: t.name,
                      value: t.name,
                    }))}
                    value={field.value}
                    onChange={field.onChange}
                    placeholder={isFetchingDropdowns ? "Loading..." : "Select Type"}
                    disabled={isFetchingDropdowns}
                  />
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="department"
              render={({ field }) => (
                <FormItem>
                  <div className="flex items-center justify-between">
                    <FormLabel className="required">Department</FormLabel>
                    {isFetchingDropdowns && (
                      <Loader2 className="h-3 w-3 animate-spin text-muted-foreground" />
                    )}
                  </div>
                  <Combobox
                    options={globalMRDepartment.map((d) => ({
                      label: d.name,
                      value: d.name,
                    }))}
                    value={field.value}
                    onChange={field.onChange}
                    placeholder={
                      isFetchingDropdowns ? "Loading..." : "Select Department"
                    }
                    disabled={isFetchingDropdowns}
                  />
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="reason"
              render={({ field }) => (
                <FormItem>
                  <div className="flex items-center justify-between">
                    <FormLabel className="required">Reason</FormLabel>
                    {isFetchingDropdowns && (
                      <Loader2 className="h-3 w-3 animate-spin text-muted-foreground" />
                    )}
                  </div>
                  <Combobox
                    options={globalMRReason.map((r) => ({
                      label: r.name,
                      value: r.name,
                    }))}
                    value={field.value}
                    onChange={field.onChange}
                    placeholder={
                      isFetchingDropdowns ? "Loading..." : "Select Reason"
                    }
                    disabled={isFetchingDropdowns}
                  />
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="location"
              render={({ field }) => (
                <FormItem>
                  <div className="flex items-center justify-between">
                    <FormLabel className="required">Location</FormLabel>
                    {isFetchingDropdowns && (
                      <Loader2 className="h-3 w-3 animate-spin text-muted-foreground" />
                    )}
                  </div>
                  <Combobox
                    options={globalMRLocation.map((l) => ({
                      label: l.name,
                      value: l.name,
                    }))}
                    value={field.value}
                    onChange={field.onChange}
                    placeholder={
                      isFetchingDropdowns ? "Loading..." : "Select Location"
                    }
                    disabled={isFetchingDropdowns}
                  />
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 bg-card text-card-foreground p-6 rounded-2xl shadow-sm border transition-colors mt-6">
            <FormField
              control={form.control}
              name="deadline"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="required">Deadline</FormLabel>
                  <FormControl>
                    <Input type="date" {...field} className="bg-background" />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="remarks"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Remarks (Optional)</FormLabel>
                  <FormControl>
                    <Input
                      {...field}
                      placeholder="Any additional instructions..."
                      className="bg-background"
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>

          <div className="bg-card text-card-foreground p-6 rounded-2xl shadow-sm border transition-colors">
            <div className="flex justify-between items-center mb-6">
              <div>
                <h2 className="text-xl font-bold">Requested Items</h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Add all the products you need for this purchase.
                </p>
              </div>
            </div>

            <div className="space-y-4">
              {fields.map((field, index) => {
                const sku = form.watch(`items.${index}.sku`);
                const imageUrl = skuToImage[sku];

                return (
                  <div
                    key={field.id}
                    className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end border-b pb-6 md:border-0 md:pb-0 group"
                  >
                    <div className="md:col-span-1 hidden md:flex items-center justify-center">
                      <div
                        className={`h-11 w-11 rounded-lg border bg-muted flex items-center justify-center overflow-hidden transition-all ${
                          imageUrl
                            ? "cursor-pointer ring-offset-2 hover:ring-2 hover:ring-primary"
                            : ""
                        }`}
                        onClick={() =>
                          imageUrl && setSelectedPreviewImage(imageUrl)
                        }
                      >
                        {imageUrl ? (
                          <img
                            src={imageUrl}
                            alt=""
                            className="object-cover h-full w-full"
                          />
                        ) : (
                          <ShoppingBag className="h-5 w-5 opacity-20" />
                        )}
                      </div>
                    </div>
                    <div className="md:col-span-5">
                      <FormField
                        control={form.control}
                        name={`items.${index}.sku`}
                        render={({ field }) => (
                          <FormItem>
                            <div className="flex items-center justify-between">
                              <FormLabel
                                className={index === 0 ? "block" : "md:hidden"}
                              >
                                SKU
                              </FormLabel>
                              {isFetchingDropdowns && (
                                <Loader2 className="h-3 w-3 animate-spin text-muted-foreground" />
                              )}
                            </div>
                            <OptimizedCombobox
                              {...field}
                              options={skuOptions}
                              onChange={(val) => {
                                field.onChange(val);
                                const uom = skuToUom[val] || "";
                                form.setValue(`items.${index}.uom`, uom);
                              }}
                              placeholder={
                                isFetchingDropdowns
                                  ? "Loading Skus..."
                                  : "Search product by SKU or Name"
                              }
                              disabled={isFetchingDropdowns}
                            />
                            {duplicateSkus.has(field.value) && (
                              <p className="text-[10px] font-bold text-red-500 mt-1 uppercase tracking-tight flex items-center gap-1">
                                <span className="h-1 w-1 rounded-full bg-red-500 animate-pulse" />
                                Product already added
                              </p>
                            )}
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                    </div>
                    <div className="md:col-span-3">
                      <FormField
                        control={form.control}
                        name={`items.${index}.qty`}
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel
                              className={index === 0 ? "block" : "md:hidden"}
                            >
                              Requested Qty
                            </FormLabel>
                            <FormControl>
                              <div className="relative">
                                <Input
                                  type="number"
                                  step="0.01"
                                  {...field}
                                  className="bg-background font-bold pr-12"
                                  placeholder="0.00"
                                />
                                <div className="absolute inset-y-0 right-3 flex items-center pointer-events-none">
                                  <span className="text-xs text-muted-foreground font-normal">
                                    {form.watch(`items.${index}.uom`) || "UNIT"}
                                  </span>
                                </div>
                              </div>
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                    </div>
                    <div className="md:col-span-2 hidden md:block">
                      <FormField
                        control={form.control}
                        name={`items.${index}.uom`}
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel
                              className={index === 0 ? "block" : "md:hidden"}
                            >
                              UOM
                            </FormLabel>
                            <FormControl>
                              <Input
                                {...field}
                                disabled
                                className="bg-muted opacity-80 cursor-not-allowed font-medium"
                              />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                    </div>
                    <div className="md:col-span-1 flex justify-end">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="text-muted-foreground hover:text-destructive hover:bg-destructive/10 rounded-full h-10 w-10 transition-colors"
                        onClick={() => remove(index)}
                        disabled={fields.length === 1}
                      >
                        <Trash2 className="h-5 w-5" />
                      </Button>
                    </div>
                  </div>
                );
              })}

              <div className="flex justify-end mt-4 px-2">
                <Button
                  type="button"
                  size="icon"
                  onClick={() => append({ sku: "", qty: 1, uom: "" })}
                  className="h-10 w-10 rounded-full shadow-lg bg-indigo-600 hover:bg-indigo-700 text-white transition-all hover:rotate-90"
                  title="Add Another Item"
                >
                  <Plus className="h-6 w-6" />
                </Button>
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-4 border-t">
            <Button
              type="button"
              variant="outline"
              onClick={() => router.back()}
              className="rounded-xl px-6"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={isSubmitting || isFetchingDropdowns}
              className="bg-primary hover:bg-primary/90 rounded-xl px-8 shadow-lg shadow-primary/20"
            >
              {isSubmitting ? (
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              ) : (
                <CheckCircle className="h-4 w-4 mr-2" />
              )}
              {isSubmitting ? "Processing..." : "Create Purchase List"}
            </Button>
          </div>
        </form>
      </Form>

      {/* Full Image Preview Dialog */}
      <Dialog
        open={!!selectedPreviewImage}
        onOpenChange={(open) => !open && setSelectedPreviewImage(null)}
      >
        <DialogContent className="max-w-3xl p-0 overflow-hidden bg-transparent border-none shadow-none">
          <DialogHeader className="sr-only">
            <DialogTitle>Product Image</DialogTitle>
          </DialogHeader>
          {selectedPreviewImage && (
            <div className="relative aspect-square w-full h-full flex items-center justify-center">
              <img
                src={selectedPreviewImage}
                alt="Product Preview"
                className="max-w-full max-h-[85vh] object-contain rounded-2xl shadow-2xl"
              />
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default withAuth(AddPurchaseListPage, [1, 2, 4, 7, 10]);
