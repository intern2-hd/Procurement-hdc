"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter, useParams } from "next/navigation";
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
import { Plus, Trash2, Loader2, ArrowLeft, Save } from "lucide-react";

const purchaseListSchema = z.object({
  type: z.string().min(1, "Type is required"),
  reason: z.string().min(1, "Reason is required"),
  location: z.string().min(1, "Location is required"),
  department: z.string().min(1, "Department is required"),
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

function EditPurchaseListPage() {
  const router = useRouter();
  const { id } = useParams();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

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
      items: [{ sku: "", qty: 0, uom: "" }],
    },
  });

  const { fields, append, remove, replace } = useFieldArray({
    control: form.control,
    name: "items",
  });

  useEffect(() => {
    const loadData = async () => {
      try {
        // First load dropdowns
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

        // Then load list details
        const listData = await PurchaseListService.getListDetails(Number(id));

        if (listData.status !== "PENDING") {
          toast.error("Only pending lists can be edited");
          router.push("/procurement/purchase-list");
          return;
        }

        form.reset({
          type: listData.type_name,
          reason: listData.reason_name,
          location: listData.location_name,
          department: listData.department_name,
          items: listData.items.map((item: any) => ({
            sku: item.sku,
            qty: item.requested_qty,
            uom: item.uom,
          })),
        });
      } catch (error) {
        console.error(error);
        toast.error("Failed to load data");
      } finally {
        setIsLoading(false);
      }
    };
    loadData();
  }, [id]);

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
      await PurchaseListService.updateList(Number(id), values);
      toast.success("Purchase list updated successfully!");
      router.push("/procurement/purchase-list");
    } catch (error) {
      toast.error("Failed to update purchase list");
    } finally {
      setIsSubmitting(false);
    }
  }

  if (isLoading) {
    return (
      <div className="flex h-screen items-center justify-center">
        <Loader2 className="h-10 w-10 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="p-6 max-w-5xl mx-auto bg-background min-h-screen text-foreground transition-colors duration-300">
      <div className="flex items-center gap-4 mb-6">
        <Button variant="ghost" size="icon" onClick={() => router.back()}>
          <ArrowLeft className="h-5 w-5" />
        </Button>
        <div>
          <h1 className="text-3xl font-bold">Edit Purchase List</h1>
          <p className="text-muted-foreground">Editing List #{id}</p>
        </div>
      </div>

      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 bg-card text-card-foreground p-6 rounded-lg shadow border transition-colors">
            <FormField
              control={form.control}
              name="type"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="required">Type</FormLabel>
                  <Combobox
                    options={globalMRType.map((t) => ({
                      label: t.name,
                      value: t.name,
                    }))}
                    value={field.value}
                    onChange={field.onChange}
                    placeholder="Select Type"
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
                  <FormLabel className="required">Department</FormLabel>
                  <Combobox
                    options={globalMRDepartment.map((d) => ({
                      label: d.name,
                      value: d.name,
                    }))}
                    value={field.value}
                    onChange={field.onChange}
                    placeholder="Select Department"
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
                  <FormLabel className="required">Reason</FormLabel>
                  <Combobox
                    options={globalMRReason.map((r) => ({
                      label: r.name,
                      value: r.name,
                    }))}
                    value={field.value}
                    onChange={field.onChange}
                    placeholder="Select Reason"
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
                  <FormLabel className="required">Location</FormLabel>
                  <Combobox
                    options={globalMRLocation.map((l) => ({
                      label: l.name,
                      value: l.name,
                    }))}
                    value={field.value}
                    onChange={field.onChange}
                    placeholder="Select Location"
                  />
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>

          <div className="bg-card text-card-foreground p-6 rounded-lg shadow border transition-colors">
            <div className="flex justify-between items-center mb-4">
              <h2 className="text-xl font-semibold">Items</h2>
            </div>

            <div className="space-y-4">
              {fields.map((field, index) => (
                <div
                  key={field.id}
                  className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end border-b pb-4 md:border-0 md:pb-0"
                >
                  <div className="md:col-span-6">
                    <FormField
                      control={form.control}
                      name={`items.${index}.sku`}
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel
                            className={index === 0 ? "block" : "md:hidden"}
                          >
                            SKU
                          </FormLabel>
                          <OptimizedCombobox
                            {...field}
                            options={skuOptions}
                            onChange={(val) => {
                              field.onChange(val);
                              const uom = skuToUom[val] || "";
                              form.setValue(`items.${index}.uom`, uom);
                            }}
                            placeholder="Select SKU"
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
                            Qty
                          </FormLabel>
                          <FormControl>
                            <Input
                              type="number"
                              step="0.01"
                              {...field}
                              className="bg-background"
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </div>
                  <div className="md:col-span-2">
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
                              className="bg-muted opacity-80 cursor-not-allowed"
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
                      className="text-destructive hover:text-destructive hover:bg-destructive/10"
                      onClick={() => remove(index)}
                      disabled={fields.length === 1}
                    >
                      <Trash2 className="h-5 w-5" />
                    </Button>
                  </div>
                </div>
              ))}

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

          <div className="flex justify-end gap-4">
            <Button type="button" variant="outline" onClick={() => router.back()}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? (
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              ) : (
                <Save className="h-4 w-4 mr-2" />
              )}
              Update Purchase List
            </Button>
          </div>
        </form>
      </Form>
    </div>
  );
}

export default withAuth(EditPurchaseListPage, [1, 2, 4, 7, 10]);
