"use client";
import { useMemo, useState } from "react";
import { useForm, useFieldArray, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { User } from "@/middleware/models/User";
import { TicketServices } from "@/middleware/services/project-house/ticketServices";
import { Product } from "@/middleware";
import { toast } from "sonner";

import { Combobox } from "@/components/ui/combobox";
import MobileTicketCard from "./Mobile-Add-ticket-form";

import { Country, State, City } from "country-state-city";
import {
  AlertCircle,
  CheckCircle2,
  Info,
  Mic,
  Plus,
  Upload,
  X,
} from "lucide-react";

import * as XLSX from "xlsx";

// Props
export type TicketFormProps = {
  allUsers: User[];
  allProducts: Product[];
};

const TICKET_TYPES = [
  { label: "Bulk", value: "Bulk" },
  { label: "Inventory", value: "Inventory" },
  { label: "Pendency", value: "Pendency" },
  { label: "Packaging", value: "Packaging" },
  { label: "Assembling", value: "Assembling" },
  { label: "Bulk-Ond", value: "Bulk-Ond" },
  { label: "NPD", value: "NPD" },
  { label: "PMN", value: "PMN" },
  { label: "Customization", value: "Customization" },
  { label: "Gate-Pass(GP Returnable)", value: "Gate-Pass(GP Returnable)" },
  { label: "Order", value: "Order" },
  { label: "PMN-Customer-Query", value: "PMN-Customer-Query" },
  { label: "Customization-Customer-Query", value: "Customization-Customer-Query" },
  { label: "Gate-Pass-Customer-Query", value: "Gate-Pass-Customer-Query" },
  { label: "Order-Customer-Query", value: "Order-Customer-Query" },
  { label: "NPD-Customer-Query", value: "NPD-Customer-Query" },
  { label: "Repair-Maintenance", value: "Repair-Maintenance" },
];

const DepartmentsTypes = [
  { label: "Sales", value: "Sales" },
  { label: "collection", value: "collection" },
  { label: "WH-Inventory", value: "WH-Inventory" },
  { label: "WH-Packaging", value: "WH-Packaging" },
  { label: "Production", value: "Production" },
  { label: "procurement", value: "procurement" },
];

const channelTypes = [
  { label: "Blinkit", value: "Blinkit" },
  { label: "Swiggy", value: "Swiggy" },
  { label: "Amazon-Fba", value: "Amazon-Fba" },
  { label: "Myntra-Sjit", value: "Myntra-Sjit" },
  { label: "Retails-Stores", value: "Retails-Stores" },
  { label: "Hamleys-Stores", value: "Hamleys-Stores" },
  { label: "Export-orders", value: "Export-orders" },
  { label: "Amazon-Exports", value: "Amazon-Exports" },
  { label: "Exports-Exclusive", value: "Exports-Exclusive" },
  { label: "Promotional", value: "Promotional" },
  { label: "Offline-Order", value: "Offline-Order" },
  { label: "Broadway", value: "Broadway" },
  { label: "Aza Fashion", value: "Aza-Fashion" },
  { label: "Other", value: "Other" },
];

const locationOptions = [
  { label: "Ahmedabad", value: "Ahmedabad" },
  { label: "Delhi", value: "Delhi" },
];

const CURRENCY_TYPES = [
  { label: "USD ($)", value: "$" },
  { label: "INR (₹)", value: "₹" },
  { label: "GBP (£)", value: "£" },
  { label: "EUR (€)", value: "€" },
];

export const stateOptions = [
  { label: "Andhra Pradesh", value: "1" },
  { label: "Arunachal Pradesh", value: "2" },
  { label: "Assam", value: "3" },
  { label: "Bihar", value: "4" },
  { label: "Chhattisgarh", value: "5" },
  { label: "Goa", value: "6" },
  { label: "Gujarat", value: "7" },
  { label: "Haryana", value: "8" },
  { label: "Himachal Pradesh", value: "9" },
  { label: "Jharkhand", value: "10" },
  { label: "Karnataka", value: "11" },
  { label: "Kerala", value: "12" },
  { label: "Madhya Pradesh", value: "13" },
  { label: "Maharashtra", value: "14" },
  { label: "Manipur", value: "15" },
  { label: "Meghalaya", value: "16" },
  { label: "Mizoram", value: "17" },
  { label: "Nagaland", value: "18" },
  { label: "Odisha", value: "19" },
  { label: "Punjab", value: "20" },
  { label: "Rajasthan", value: "21" },
  { label: "Sikkim", value: "22" },
  { label: "Tamil Nadu", value: "23" },
  { label: "Telangana", value: "24" },
  { label: "Tripura", value: "25" },
  { label: "Uttar Pradesh", value: "26" },
  { label: "Uttarakhand", value: "27" },
  { label: "West Bengal", value: "28" },

  // Union Territories (if needed)
  { label: "Andaman & Nicobar Islands", value: "29" },
  { label: "Chandigarh", value: "30" },
  { label: "Dadra & Nagar Haveli and Daman & Diu", value: "31" },
  { label: "Delhi", value: "32" },
  { label: "Jammu & Kashmir", value: "33" },
  { label: "Ladakh", value: "34" },
  { label: "Lakshadweep", value: "35" },
  { label: "Puducherry", value: "36" },
];

const HAMLEYS_STORES = [
  { label: "RBL Hamleys Palladium Mall MH", value: "1" },
  { label: "RBL Hamleys MallofAsia KA", value: "2" },
  { label: "RBL-Hamleysplay-Palladiummall-", value: "3" },
  { label: "RLHL Hamleys Express Avenue St", value: "4" },
  { label: "Hamleys PMC Banglore KA", value: "5" },
  { label: "RLHL Hamleys Elante Mall Chand", value: "6" },
  { label: "RLHL Hemleys Ambience Mall - V", value: "7" },
  { label: "RLHL Hamleys PMC Chennai", value: "8" },
  { label: "RLHL Hamleys Ambience Mall Gur", value: "9" },
  { label: "RLHL_Hamleys_Selectcity_Delhi", value: "10" },
  { label: "Hamleys Mall of india Noida", value: "11" },
  { label: "RLHL-HAMLEYS-HYD-TG", value: "12" },
  { label: "RLHL-HAMLEYS-SOUTHCITY-WB", value: "13" },
  { label: "Hamleys HSRLAYOUT-Karnatak", value: "14" },
  { label: "RBL-HAMLEYS-JWD-MH", value: "15" },
  // Add more stores here...
];

const BROADWAY_STATES = [
  { label: "Telangana", value: "24" },
  { label: "Delhi", value: "32" },
];

const BROADWAY_CITIES: Record<string, { label: string; value: string }[]> = {
  "24": [{ label: "Hyderabad", value: "Hyderabad" }],
  "32": [{ label: "Delhi", value: "Delhi" }],
};

// Schema
const ticketFormSchema = z.object({
  tickets: z
    .array(
      z
        .object({
          ticket_type: z.string().min(1, "Ticket Type is required"),
          owner_id: z.coerce.number().min(1, "Owner is required"),
          project_name: z.string().optional(),

          deadline_date: z.string().min(1, "deadline date is required"),
          remarks: z.string().optional(),
          Assigned_department: z.string().min(1, "Assigned department is required"),
          location: z.string().optional(),
          channel: z.string().optional(),
          shipped_to_state_id: z.string().optional(),
          shipped_to_city: z.string().optional(),

          hamleys_store_id: z.string().optional(),

          company_name: z.string().optional(),
          customer_name: z.string().optional(),
          customer_address: z.string().optional(),
          customer_pincode: z.string().optional(),
          customer_phone: z.string().optional(),
          customer_email: z.string().optional(),
          shipped_to_country: z.string().optional(),
          shipped_to_state_name: z.string().optional(),
          currency: z.string().optional(),
          courier_charges: z.string().optional(),
          export_items: z
            .array(
              z.object({
                sku_id: z.coerce.number().min(1, "SKU is required"),
                quantity: z.coerce.number().min(1, "Quantity must be at least 1"),
                price: z.coerce.number().min(0, "Price must be >= 0"),
              }),
            )
            .optional(),

          // Recipient (Ship To) fields
          recipient_name: z.string().optional(),
          recipient_company: z.string().optional(),
          recipient_address: z.string().optional(),
          recipient_pincode: z.string().optional(),
          recipient_country: z.string().optional(),
          recipient_state_id: z.string().optional(),
          recipient_state_name: z.string().optional(),
          recipient_city: z.string().optional(),
          recipient_email: z.string().optional(),
          recipient_phone: z.string().optional(),

          // Bill To fields
          bill_name: z.string().optional(),
          bill_company: z.string().optional(),
          bill_address: z.string().optional(),
          bill_pincode: z.string().optional(),
          bill_country: z.string().optional(),
          bill_state_id: z.string().optional(),
          bill_state_name: z.string().optional(),
          bill_city: z.string().optional(),
          bill_email: z.string().optional(),
          bill_phone: z.string().optional(),
        })
        .superRefine((data, ctx) => {
          if (data.channel === "Export-orders") {
            if (
              !data.customer_pincode ||
              data.customer_pincode.trim().length === 0
            ) {
              ctx.addIssue({
                code: z.ZodIssueCode.custom,
                message: "Pincode is required for export channels",
                path: ["customer_pincode"],
              });
            }
            if (!data.customer_phone || data.customer_phone.trim().length === 0) {
              ctx.addIssue({
                code: z.ZodIssueCode.custom,
                message: "Phone number is required for export channels",
                path: ["customer_phone"],
              });
            }
          }
        }),
    )
    .min(1, "At least one ticket is required"),
});

type TicketFormType = z.infer<typeof ticketFormSchema>;

export default function TicketForm({ allUsers, allProducts }: TicketFormProps) {
  const skuOptions = useMemo(
    () => allProducts.map((p) => ({ label: p.sku, value: String(p.id) })),
    [allProducts],
  );

  const form = useForm<TicketFormType>({
    resolver: zodResolver(ticketFormSchema),
    defaultValues: {
      tickets: [
        {
          owner_id: 0,
          ticket_type: "",
          project_name: "",
          deadline_date: "",
          remarks: "",
          Assigned_department: "",
          location: "Ahmedabad",
          channel: "",
          currency: "",
          courier_charges: "",
          shipped_to_state_id: "",
          shipped_to_city: "",
          company_name: "",
          customer_name: "",
          customer_address: "",
          customer_pincode: "",
          customer_phone: "",
          customer_email: "",
          shipped_to_country: "",
          shipped_to_state_name: "",
          export_items: [],

          recipient_name: "",
          recipient_company: "",
          recipient_address: "",
          recipient_pincode: "",
          recipient_country: "",
          recipient_state_id: "",
          recipient_state_name: "",
          recipient_city: "",
          recipient_email: "",
          recipient_phone: "",

          bill_name: "",
          bill_company: "",
          bill_address: "",
          bill_pincode: "",
          bill_country: "",
          bill_state_id: "",
          bill_state_name: "",
          bill_city: "",
          bill_email: "",
          bill_phone: "",
        },
      ],
    },
  });

  const { fields, append, remove } = useFieldArray({
    control: form.control,
    name: "tickets",
  });

  const [isSubmitting, setIsSubmitting] = useState(false);

  // Stores files as: { 0: { images: [...], voice: File }, 1: { ... } }
  const [ticketFiles, setTicketFiles] = useState<
    Record<number, { images?: File[]; voice?: File }>
  >({});

  const handleFileChange = (
    index: number,
    type: "images" | "voice",
    files: FileList | null,
  ) => {
    if (!files) return;
    const fileArray = Array.from(files);

    setTicketFiles((prev) => ({
      ...prev,
      [index]: {
        ...prev[index],
        [type]:
          type === "images"
            ? [...(prev[index]?.images || []), ...fileArray]
            : fileArray[0],
      },
    }));
  };

  const startRecording = (index: number) => {
    toast.info(
      "Voice recording is not configured yet. Please upload an audio file instead.",
    );
  };

  const [excelErrors, setExcelErrors] = useState<Record<number, string[]>>({});

  const indiaStates = State.getStatesOfCountry("IN").map((s) => ({
    label: s.name,
    value: s.isoCode, // important
  }));

  const [cityOptions, setCityOptions] = useState<
    { label: string; value: string }[]
  >([]);

  const STATE_ID_TO_ISO: Record<string, string> = {
    "1": "AP",
    "2": "AR",
    "3": "AS",
    "4": "BR",
    "5": "CT",
    "6": "GA",
    "7": "GJ",
    "8": "HR",
    "9": "HP",
    "10": "JH",
    "11": "KA",
    "12": "KL",
    "13": "MP",
    "14": "MH",
    "15": "MN",
    "16": "ML",
    "17": "MZ",
    "18": "NL",
    "19": "OR",
    "20": "PB",
    "21": "RJ",
    "22": "SK",
    "23": "TN",
    "24": "TG",
    "25": "TR",
    "26": "UP",
    "27": "UK",
    "28": "WB",
    "29": "AN",
    "30": "CH",
    "31": "DN",
    "32": "DL",
    "33": "JK",
    "34": "LA",
    "35": "LD",
    "36": "PY",
  };

  const handleStateChange = (stateId: string) => {
    const isoCode = STATE_ID_TO_ISO[stateId];
    if (!isoCode) return;

    const cities = City.getCitiesOfState("IN", isoCode).map((c) => ({
      label: c.name,
      value: c.name,
    }));

    setCityOptions(cities);
  };

  // Owner dropdown options
  const ownerOptions = useMemo(
    () =>
      allUsers
        .filter((u) => u.name || u.email)
        .map((u) => ({
          label: u.name || u.email,
          // ✅ FIX 1: Convert value to string for Combobox compatibility
          value: String(u.id),
        })),
    [allUsers],
  );
  // Add new row
  const handleAdd = () => {
    append({
      owner_id: 0,
      ticket_type: "",
      project_name: "",
      deadline_date: "",
      remarks: "",
      Assigned_department: "",
      location: "Ahmedabad",
      company_name: "",
      customer_name: "",
      customer_address: "",
      customer_pincode: "",
      customer_phone: "",
      customer_email: "",
      shipped_to_country: "",
      shipped_to_state_name: "",
      currency: "",
      courier_charges: "",
      export_items: [],
    });
  };

  // Submit form
  const handleFormSubmit = async (data: TicketFormType) => {
    setIsSubmitting(true);
    const formData = new FormData();

    // Currency mapping helper
    const currencyMap: Record<string, string> = {
      "€": "Eur",
      $: "Usd",
      "£": "Gbp",
      "₹": "Inr",
    };

    try {
      const mappedTickets = data.tickets.map((t, index) => {
        const newT = { ...t };
        newT.location = (newT.location && newT.location.trim()) ? newT.location.trim() : "Ahmedabad";

        // 1. Get Country Name instead of ISO Code
        const countryCode = newT.shipped_to_country || "IN";
        const countryObj = Country.getCountryByCode(countryCode);
        // Send "FRANCE" instead of "FR"
        newT.shipped_to_country = countryObj ? countryObj.name : countryCode;

        // 2. Map Currency Symbol to Code (e.g., € -> EUR)
        if (newT.currency && currencyMap[newT.currency]) {
          newT.currency = currencyMap[newT.currency];
        }

        // 3. Keep your existing State Logic
        if (countryCode === "IN" && newT.shipped_to_state_id) {
          const foundId = Object.keys(STATE_ID_TO_ISO).find(
            (key) => STATE_ID_TO_ISO[key] === newT.shipped_to_state_id,
          );
          if (foundId) newT.shipped_to_state_id = foundId;
        } else if (countryCode !== "IN") {
          newT.shipped_to_state_id = "";
        }

        // 4. Map recipient and bill countries
        if (newT.recipient_country) {
          const rCountryObj = Country.getCountryByCode(newT.recipient_country);
          if (rCountryObj) newT.recipient_country = rCountryObj.name;
        }
        if (newT.bill_country) {
          const bCountryObj = Country.getCountryByCode(newT.bill_country);
          if (bCountryObj) newT.bill_country = bCountryObj.name;
        }

        // 5. Map recipient and bill states
        if (
          newT.recipient_country === "India" ||
          newT.recipient_country === "IN" ||
          (newT.recipient_country === "" &&
            (!newT.recipient_country || newT.recipient_country === "IN"))
        ) {
          if (newT.recipient_state_id) {
            const foundId = Object.keys(STATE_ID_TO_ISO).find(
              (key) => STATE_ID_TO_ISO[key] === newT.recipient_state_id,
            );
            if (foundId) newT.recipient_state_id = foundId;
          }
        } else {
          newT.recipient_state_id = "";
        }

        if (
          newT.bill_country === "India" ||
          newT.bill_country === "IN" ||
          (newT.bill_country === "" &&
            (!newT.bill_country || newT.bill_country === "IN"))
        ) {
          if (newT.bill_state_id) {
            const foundId = Object.keys(STATE_ID_TO_ISO).find(
              (key) => STATE_ID_TO_ISO[key] === newT.bill_state_id,
            );
            if (foundId) newT.bill_state_id = foundId;
          }
        } else {
          newT.bill_state_id = "";
        }

        return newT;
      });

      console.log("🚀 Mapped Tickets (Pre-Submission):", mappedTickets);

      formData.append("tickets_data", JSON.stringify(mappedTickets));

      // ... (rest of your file attachment logic remains the same)
      data.tickets.forEach((_, index) => {
        const rowFiles = ticketFiles[index];
        if (rowFiles) {
          if (rowFiles.images) {
            rowFiles.images.forEach((file) =>
              formData.append(`images_${index}`, file),
            );
          }
          if (rowFiles.voice) {
            formData.append(`voice_${index}`, rowFiles.voice);
          }
        }
      });

      await TicketServices.createTicket(formData);
      toast.success("✅ Tickets and attachments created successfully!");

      setTimeout(() => {
        window.location.href = "/project-house/Tickets";
      }, 600);
    } catch (err: any) {
      console.error("Submission error:", err);
      toast.error(err.message || "❌ Failed to create tickets.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleExcelUpload = (
    e: React.ChangeEvent<HTMLInputElement>,
    ticketIndex: number,
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const data = new Uint8Array(event.target?.result as ArrayBuffer);
      const workbook = XLSX.read(data, { type: "array" });
      const sheetName = workbook.SheetNames[0];
      const worksheet = workbook.Sheets[sheetName];

      const jsonData = XLSX.utils.sheet_to_json(worksheet);

      const newItems: any[] = [];
      const missingSkus: string[] = [];

      jsonData.forEach((row: any) => {
        // Debug: See what the row looks like in the console
        console.log("Processing Row:", row);

        // Match keys regardless of case (sku vs SKU, qty vs Qty)
        const skuInput = String(row.sku || row.SKU || "").trim();
        const quantityInput = row.qty || row.QTY || row.Quantity || row.Qty || 1;
        const priceInput = row.rate || row.RATE || row.Price || row.Rate || 0;

        // Find matching SKU in your existing skuOptions
        const foundSku = skuOptions.find(
          (opt) =>
            opt.label.toLowerCase() === skuInput.toLowerCase() ||
            String(opt.value).toLowerCase() === skuInput.toLowerCase(),
        );

        if (foundSku) {
          newItems.push({
            sku_id: Number(foundSku.value),
            quantity: Number(quantityInput),
            price: Number(priceInput),
          });
        } else if (skuInput) {
          missingSkus.push(skuInput);
        }
      });

      // ✅ FIX: Use 'ticketIndex' here instead of 'index'
      const currentItems =
        form.getValues(`tickets.${ticketIndex}.export_items`) || [];
      form.setValue(`tickets.${ticketIndex}.export_items`, [
        ...currentItems,
        ...newItems,
      ]);

      setExcelErrors((prev) => ({ ...prev, [ticketIndex]: missingSkus }));

      if (missingSkus.length > 0) {
        toast.error(`⚠️ Missing SKUs: ${missingSkus.join(", ")}`);
      } else {
        toast.success(`✅ Added ${newItems.length} items from Excel.`);
      }

      e.target.value = "";
    };
    reader.readAsArrayBuffer(file);
  };

  return (
    <form onSubmit={form.handleSubmit(handleFormSubmit)} className="p-4">
      <div className="border border-gray-700 dark:border-gray-800 p-6 rounded-lg bg-white dark:bg-gray-900 shadow-xl">
        <h2 className="text-xl font-semibold mb-6 text-gray-900 dark:text-white">
          Project Bifurcation
        </h2>

        {/* Dynamic Fields */}
        {fields.map((field, index) => {
          // ✅ REQUIRED FIX — Now index is defined and usable
          const currentTicketType = form.watch(`tickets.${index}.ticket_type`);

          const currentChannelType = form.watch(`tickets.${index}.channel`);
          const isBulk = currentTicketType === "Bulk";
          const isAssembling = currentTicketType === "Assembling";
          const isBulkOnd = currentTicketType === "Bulk-Ond";

          const currentCountry = form.watch(`tickets.${index}.shipped_to_country`);
          const currentStateIso = form.watch(
            `tickets.${index}.shipped_to_state_id`,
          );
          const rowCountryOptions = Country.getAllCountries().map((c) => ({
            label: c.name,
            value: c.isoCode,
          }));
          const activeCountry = currentCountry || "IN";
          const rowStateOptions = State.getStatesOfCountry(activeCountry).map(
            (s) => ({ label: s.name, value: s.isoCode }),
          );
          const rowCityOptions = currentStateIso
            ? City.getCitiesOfState(activeCountry, currentStateIso).map((c) => ({
              label: c.name,
              value: c.name,
            }))
            : [];

          // Recipient Country, State, City options
          const currentRecipientCountry =
            form.watch(`tickets.${index}.recipient_country`) || "IN";
          const currentRecipientStateIso = form.watch(
            `tickets.${index}.recipient_state_id`,
          );
          const recipientStateOptions = State.getStatesOfCountry(
            currentRecipientCountry,
          ).map((s) => ({ label: s.name, value: s.isoCode }));
          const recipientCityOptions = currentRecipientStateIso
            ? City.getCitiesOfState(
              currentRecipientCountry,
              currentRecipientStateIso,
            ).map((c) => ({ label: c.name, value: c.name }))
            : [];

          // Bill To Country, State, City options
          const currentBillCountry =
            form.watch(`tickets.${index}.bill_country`) || "IN";
          const currentBillStateIso = form.watch(`tickets.${index}.bill_state_id`);
          const billStateOptions = State.getStatesOfCountry(currentBillCountry).map(
            (s) => ({ label: s.name, value: s.isoCode }),
          );
          const billCityOptions = currentBillStateIso
            ? City.getCitiesOfState(currentBillCountry, currentBillStateIso).map(
              (c) => ({ label: c.name, value: c.name }),
            )
            : [];

          return (
            <div key={field.id}>
              <div className="block md:hidden">
                <MobileTicketCard
                  index={index}
                  field={field}
                  form={form}
                  ownerOptions={ownerOptions}
                  DepartmentsTypes={DepartmentsTypes}
                  TICKET_TYPES={TICKET_TYPES}
                  channelTypes={channelTypes}
                  currentTicketType={currentTicketType}
                  remove={remove}
                />
              </div>
              <div className="hidden md:block">
                <div className="border-b border-gray-700 dark:border-gray-800 pb-4 mb-4">
                  <div className="grid grid-cols-4 gap-4 items-start">
                    {/* Owner */}
                    <div>
                      <label className="block text-sm font-medium text-gray-900 dark:text-white">
                        Owner *
                      </label>

                      <Controller
                        name={`tickets.${index}.owner_id`}
                        control={form.control}
                        render={({ field }) => (
                          <Combobox
                            options={ownerOptions}
                            value={String(field.value || "")}
                            onChange={(selectedValue: string) => {
                              field.onChange(Number(selectedValue));
                            }}
                            placeholder="Select or Search Owner"
                            className="w-full"
                          />
                        )}
                      />

                      {form.formState.errors.tickets?.[index]?.owner_id && (
                        <p className="text-red-500 text-xs mt-1">
                          {form.formState.errors.tickets[index].owner_id?.message}
                        </p>
                      )}
                    </div>

                    {/* Ticket Type */}
                    <div>
                      <label className="block text-sm font-medium text-gray-900 dark:text-white">
                        Ticket type *
                      </label>

                      <Controller
                        name={`tickets.${index}.ticket_type`}
                        control={form.control}
                        render={({ field }) => (
                          <Combobox
                            options={TICKET_TYPES}
                            value={field.value || ""}
                            onChange={(val) => {
                              field.onChange(val);

                              if (val === "Bulk") {
                                // force collection
                                form.setValue(
                                  `tickets.${index}.Assigned_department`,
                                  "collection",
                                  { shouldDirty: true },
                                );
                              } else if (val === "Assembling" || val === "Bulk-Ond") {
                                // force WH-Packaging
                                form.setValue(
                                  `tickets.${index}.Assigned_department`,
                                  "WH-Packaging",
                                  { shouldDirty: true },
                                );
                              } else {
                                // clear only if it was auto-set
                                const dept = form.getValues(
                                  `tickets.${index}.Assigned_department`,
                                );
                                if (
                                  dept === "collection" ||
                                  dept === "WH-Packaging"
                                ) {
                                  form.setValue(
                                    `tickets.${index}.Assigned_department`,
                                    "",
                                    { shouldDirty: true },
                                  );
                                }
                              }
                            }}
                            placeholder="Select Type"
                            className="w-full"
                          />
                        )}
                      />

                      {form.formState.errors.tickets?.[index]?.ticket_type && (
                        <p className="text-red-500 text-xs mt-1">
                          {
                            form.formState.errors.tickets[index].ticket_type
                              ?.message
                          }
                        </p>
                      )}
                    </div>

                    {/* Project Name */}
                    <div>
                      <label className="block text-sm font-medium text-gray-900 dark:text-white">
                        Project Name *
                      </label>
                      <Controller
                        name={`tickets.${index}.project_name`}
                        control={form.control}
                        render={({ field }) => (
                          <input
                            {...field}
                            type="text"
                            placeholder="Enter Project Name"
                            className="w-full border border-gray-300 rounded px-3 py-2 bg-white text-gray-900 dark:bg-gray-900 dark:border-gray-700 dark:text-white focus:ring-blue-500 focus:border-blue-500"
                          />
                        )}
                      />
                    </div>

                    {/* Deadline */}
                    <div>
                      <label className="block text-sm font-medium text-gray-900 dark:text-white">
                        Deadline *
                      </label>
                      <Controller
                        name={`tickets.${index}.deadline_date`}
                        control={form.control}
                        render={({ field }) => (
                          <input
                            {...field}
                            type="date"
                            className="w-full border border-gray-300 rounded px-3 py-2 bg-white text-gray-900 dark:bg-gray-800 dark:border-gray-700 dark:text-white focus:ring-blue-500 focus:border-blue-500"
                          />
                        )}
                      />
                    </div>

                    {/* Department */}
                    <div>
                      <label className="block text-sm font-medium text-gray-900 dark:text-white">
                        Assign Department*
                      </label>

                      <Controller
                        name={`tickets.${index}.Assigned_department`}
                        control={form.control}
                        render={({ field }) => (
                          <Combobox
                            options={DepartmentsTypes}
                            value={field.value || ""}
                            onChange={field.onChange}
                            placeholder="Select Department"
                            className="w-full"
                            disabled={isBulk || isAssembling || isBulkOnd}
                          />
                        )}
                      />

                      {form.formState.errors.tickets?.[index]
                        ?.Assigned_department && (
                          <p className="text-red-500 text-xs mt-1">
                            {
                              form.formState.errors.tickets[index].Assigned_department
                                ?.message
                            }
                          </p>
                        )}
                    </div>

                    {/* Location */}
                    <div>
                      <label className="block text-sm font-medium text-gray-900 dark:text-white">
                        Location *
                      </label>

                      <Controller
                        name={`tickets.${index}.location`}
                        control={form.control}
                        render={({ field }) => (
                          <Combobox
                            options={locationOptions}
                            value={field.value || "Ahmedabad"}
                            onChange={(val) => field.onChange(val || "Ahmedabad")}
                            placeholder="Select Location"
                            className="w-full"
                          />
                        )}
                      />

                      {form.formState.errors.tickets?.[index]?.location && (
                        <p className="text-red-500 text-xs mt-1">
                          {form.formState.errors.tickets[index].location?.message}
                        </p>
                      )}
                    </div>

                    {/* Remarks */}
                    <div className="col-span-1 md:col-span-2">
                      <label className="block text-sm font-medium text-gray-900 dark:text-white">
                        Remarks
                      </label>

                      <Controller
                        name={`tickets.${index}.remarks`}
                        control={form.control}
                        render={({ field }) => (
                          <textarea
                            {...field}
                            rows={2}
                            placeholder="Enter Remarks"
                            className="w-full border border-gray-300 rounded px-3 py-2 bg-white text-gray-900 dark:bg-gray-800 dark:border-gray-700 dark:text-white focus:ring-blue-500 focus:border-blue-500"
                          />
                        )}
                      />
                    </div>

                    {/* Channel (Visible only for Bulk, Customization) */}
                    {["Bulk", "Customization"].includes(currentTicketType) && (
                      <div>
                        <label className="block text-sm font-medium text-gray-900 dark:text-white">
                          Channel *
                        </label>

                        <Controller
                          name={`tickets.${index}.channel`}
                          control={form.control}
                          render={({ field }) => (
                            <Combobox
                              options={channelTypes}
                              value={field.value || ""}
                              onChange={(val) => {
                                field.onChange(val);
                                if (val === "Aza-Fashion") {
                                  form.setValue(`tickets.${index}.shipped_to_state_id`, "14");
                                  handleStateChange("14");
                                  form.setValue(`tickets.${index}.shipped_to_city`, "Mumbai");
                                }
                              }}
                              placeholder="Select Channel"
                              className="w-full"
                            />
                          )}
                        />

                        {form.formState.errors.tickets?.[index]?.channel && (
                          <p className="text-red-500 text-xs mt-1">
                            {form.formState.errors.tickets[index].channel?.message}
                          </p>
                        )}
                      </div>
                    )}

                    {/* State Dropdown (ONLY when Bulk/Customization and specific channels) */}
                    {["Bulk", "Customization"].includes(currentTicketType) && [
                      "Blinkit",
                      "Amazon-Fba",
                      "Hamleys-Stores",
                      "Swiggy",
                      "Myntra-Sjit",
                      "Aza-Fashion",
                    ].includes(currentChannelType) && (
                        <>
                          <div>
                            <label className="block text-sm font-medium text-gray-900 dark:text-white">
                              Shipped To State *
                            </label>

                            <Controller
                              name={`tickets.${index}.shipped_to_state_id`}
                              control={form.control}
                              render={({ field }) => (
                                <Combobox
                                  options={stateOptions}
                                  value={field.value || ""}
                                  onChange={(value) => {
                                    field.onChange(value);
                                    handleStateChange(value);
                                  }}
                                  placeholder="Select State"
                                  className="w-full"
                                />
                              )}
                            />

                            {form.formState.errors.tickets?.[index]
                              ?.shipped_to_state_id && (
                                <p className="text-red-500 text-xs mt-1">
                                  {
                                    form.formState.errors.tickets[index]
                                      .shipped_to_state_id?.message
                                  }
                                </p>
                              )}
                          </div>
                        </>
                      )}

                    {["Bulk", "Customization"].includes(currentTicketType) && ["Amazon-Fba", "Hamleys-Stores", "Myntra-Sjit", "Aza-Fashion"].includes(
                      currentChannelType,
                    ) && (
                        <div>
                          <label className="block text-sm font-medium text-gray-900 dark:text-white">
                            Shipped To City *
                          </label>

                          <Controller
                            name={`tickets.${index}.shipped_to_city`}
                            control={form.control}
                            render={({ field }) => (
                              <Combobox
                                options={cityOptions}
                                value={field.value || ""}
                                onChange={field.onChange}
                                placeholder="Select City"
                                className="w-full"
                              />
                            )}
                          />
                        </div>
                      )}

                    {["Bulk", "Customization"].includes(currentTicketType) && currentChannelType === "Hamleys-Stores" && (
                      <div className="col-span-1 md:col-span-1">
                        <label className="block text-sm font-medium text-gray-900 dark:text-white">
                          Select Hamleys Store *
                        </label>
                        <Controller
                          name={`tickets.${index}.hamleys_store_id`}
                          control={form.control}
                          render={({ field }) => (
                            <Combobox
                              options={HAMLEYS_STORES}
                              value={field.value || ""}
                              onChange={(val) => {
                                field.onChange(val);
                                // Optional: Auto-set state/city if your HAMLEYS_STORES object has that data
                              }}
                              placeholder="Search Store..."
                              className="w-full"
                            />
                          )}
                        />
                        {form.formState.errors.tickets?.[index]
                          ?.hamleys_store_id && (
                            <p className="text-red-500 text-xs mt-1">
                              {
                                form.formState.errors.tickets[index].hamleys_store_id
                                  ?.message
                              }
                            </p>
                          )}
                      </div>
                    )}

                    {/* Broadway Store Fields */}
                    {["Bulk", "Customization"].includes(currentTicketType) && currentChannelType === "Broadway" && (
                      <>
                        <div>
                          <label className="block text-sm font-medium text-gray-900 dark:text-white">
                            Shipped To State *
                          </label>
                          <Controller
                            name={`tickets.${index}.shipped_to_state_id`}
                            control={form.control}
                            render={({ field }) => (
                              <Combobox
                                options={BROADWAY_STATES}
                                value={field.value || ""}
                                onChange={(value) => {
                                  field.onChange(value);
                                  form.setValue(`tickets.${index}.shipped_to_city`, "");
                                }}
                                placeholder="Select State"
                                className="w-full"
                              />
                            )}
                          />
                        </div>

                        <div>
                          <label className="block text-sm font-medium text-gray-900 dark:text-white">
                            Shipped To City *
                          </label>
                          <Controller
                            name={`tickets.${index}.shipped_to_city`}
                            control={form.control}
                            render={({ field }) => {
                              const selectedState = form.watch(`tickets.${index}.shipped_to_state_id`);
                              const cityOpts = BROADWAY_CITIES[selectedState] || [];
                              return (
                                <Combobox
                                  options={cityOpts}
                                  value={field.value || ""}
                                  onChange={field.onChange}
                                  placeholder="Select City"
                                  className="w-full"
                                />
                              );
                            }}
                          />
                        </div>
                      </>
                    )}

                    {/* Export Orders Specific Fields */}
                    {["Bulk", "Customization"].includes(currentTicketType) && ["Export-orders", "Amazon-Exports"].includes(
                      currentChannelType || "",
                    ) && (
                        <div className="col-span-4 mt-4 p-6 bg-blue-50/50 dark:bg-blue-900/10 rounded-2xl border border-blue-100 dark:border-blue-800 space-y-6">
                          <div className="flex items-center gap-2 pb-2 border-b border-blue-100 dark:border-blue-800">
                            <div className="p-2 bg-blue-100 dark:bg-blue-900 rounded-lg">
                              <Info className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                            </div>
                            <h3 className="font-bold text-blue-900 dark:text-blue-100 uppercase tracking-tight">
                              Customer Details (Export Orders)
                            </h3>
                          </div>

                          {/* --- PART 1: CUSTOMER DETAILS --- */}
                          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                            <div>
                              <label className="block text-xs font-bold text-blue-700 dark:text-blue-300 uppercase mb-1">
                                Customer Name
                              </label>
                              <input
                                {...form.register(`tickets.${index}.customer_name`)}
                                className="w-full border border-gray-300 rounded-lg px-3 py-2 bg-white dark:bg-gray-800 focus:ring-2 focus:ring-blue-500 outline-none text-sm"
                                placeholder="Name"
                              />
                            </div>

                            <div>
                              <label className="block text-xs font-bold text-blue-700 dark:text-blue-300 uppercase mb-1">
                                Company Name
                              </label>
                              <input
                                {...form.register(`tickets.${index}.company_name`)}
                                className="w-full border border-gray-300 rounded-lg px-3 py-2 bg-white dark:bg-gray-800 focus:ring-2 focus:ring-blue-500 outline-none text-sm"
                                placeholder="Company Name"
                              />
                            </div>

                            <div>
                              <label className="block text-xs font-bold text-blue-700 dark:text-blue-300 uppercase mb-1">
                                Email Address
                              </label>
                              <input
                                {...form.register(`tickets.${index}.customer_email`)}
                                className="w-full border border-gray-300 rounded-lg px-3 py-2 bg-white dark:bg-gray-800 focus:ring-2 focus:ring-blue-500 outline-none text-sm"
                                placeholder="Email"
                              />
                            </div>

                            <div>
                              <label className="block text-xs font-bold text-blue-700 dark:text-blue-300 uppercase mb-1">
                                Phone No
                              </label>
                              <input
                                {...form.register(`tickets.${index}.customer_phone`)}
                                className="w-full border border-gray-300 rounded-lg px-3 py-2 bg-white dark:bg-gray-800 focus:ring-2 focus:ring-blue-500 outline-none text-sm"
                                placeholder="Phone"
                              />
                              {form.formState.errors.tickets?.[index]
                                ?.customer_phone && (
                                  <p className="text-xs text-red-500 mt-1 font-bold">
                                    {
                                      form.formState.errors.tickets[index]
                                        .customer_phone?.message
                                    }
                                  </p>
                                )}
                            </div>

                            <div>
                              <label className="block text-xs font-bold text-blue-700 dark:text-blue-300 uppercase mb-1">
                                Pincode
                              </label>
                              <input
                                {...form.register(
                                  `tickets.${index}.customer_pincode`,
                                )}
                                className="w-full border border-gray-300 rounded-lg px-3 py-2 bg-white dark:bg-gray-800 focus:ring-2 focus:ring-blue-500 outline-none text-sm"
                                placeholder="Pincode"
                              />
                              {form.formState.errors.tickets?.[index]
                                ?.customer_pincode && (
                                  <p className="text-xs text-red-500 mt-1 font-bold">
                                    {
                                      form.formState.errors.tickets[index]
                                        .customer_pincode?.message
                                    }
                                  </p>
                                )}
                            </div>

                            <div className="md:col-span-4">
                              <label className="block text-xs font-bold text-blue-700 dark:text-blue-300 uppercase mb-1">
                                Delivery Address
                              </label>
                              <textarea
                                {...form.register(
                                  `tickets.${index}.customer_address`,
                                )}
                                rows={2}
                                className="w-full border border-gray-300 rounded-lg px-3 py-2 bg-white dark:bg-gray-800 focus:ring-2 focus:ring-blue-500 outline-none text-sm"
                                placeholder="Full Address"
                              />
                            </div>

                            <div>
                              <label className="block text-xs font-bold text-blue-700 dark:text-blue-300 uppercase mb-1">
                                Country
                              </label>
                              <Controller
                                name={`tickets.${index}.shipped_to_country`}
                                control={form.control}
                                render={({ field }) => (
                                  <Combobox
                                    options={rowCountryOptions}
                                    value={field.value || ""}
                                    onChange={(val) => {
                                      field.onChange(val);
                                      form.setValue(
                                        `tickets.${index}.shipped_to_state_id`,
                                        "",
                                      );
                                      form.setValue(
                                        `tickets.${index}.shipped_to_state_name`,
                                        "",
                                      );
                                      form.setValue(
                                        `tickets.${index}.shipped_to_city`,
                                        "",
                                      );
                                    }}
                                    placeholder="Select Country"
                                    className="w-full"
                                  />
                                )}
                              />
                            </div>

                            <div>
                              <label className="block text-xs font-bold text-blue-700 dark:text-blue-300 uppercase mb-1">
                                State
                              </label>
                              <Controller
                                name={`tickets.${index}.shipped_to_state_id`}
                                control={form.control}
                                render={({ field }) => (
                                  <Combobox
                                    options={rowStateOptions}
                                    value={field.value || ""}
                                    onChange={(val) => {
                                      field.onChange(val);
                                      const sName =
                                        rowStateOptions.find((s) => s.value === val)
                                          ?.label || "";
                                      form.setValue(
                                        `tickets.${index}.shipped_to_state_name`,
                                        sName,
                                      );
                                      form.setValue(
                                        `tickets.${index}.shipped_to_city`,
                                        "",
                                      );
                                    }}
                                    placeholder="Select State"
                                    className="w-full"
                                  />
                                )}
                              />
                            </div>

                            <div>
                              <label className="block text-xs font-bold text-blue-700 dark:text-blue-300 uppercase mb-1">
                                City
                              </label>
                              <Controller
                                name={`tickets.${index}.shipped_to_city`}
                                control={form.control}
                                render={({ field }) => (
                                  <Combobox
                                    options={rowCityOptions}
                                    value={field.value || ""}
                                    onChange={field.onChange}
                                    placeholder="Select City"
                                    className="w-full"
                                  />
                                )}
                              />
                            </div>
                          </div>
                        </div>
                      )}

                    {/* Exports-Exclusive Specific Fields */}
                    {["Bulk", "Customization"].includes(currentTicketType) && currentChannelType === "Exports-Exclusive" && (
                      <div className="col-span-4 mt-4 p-6 bg-blue-50/50 dark:bg-blue-900/10 rounded-2xl border border-blue-100 dark:border-blue-800 space-y-6 animate-in fade-in slide-in-from-top-1">
                        {/* --- PART 1: RECIPIENT DETAILS --- */}
                        <div className="space-y-4">
                          <div className="flex items-center gap-2 pb-2 border-b border-blue-100 dark:border-blue-800">
                            <div className="p-2 bg-blue-100 dark:bg-blue-900 rounded-lg">
                              <Info className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                            </div>
                            <h3 className="font-bold text-blue-900 dark:text-blue-100 uppercase tracking-tight">
                              Recipient Details
                            </h3>
                          </div>

                          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                            <div>
                              <label className="block text-xs font-bold text-blue-700 dark:text-blue-300 uppercase mb-1">
                                Recipient Name
                              </label>
                              <input
                                {...form.register(
                                  `tickets.${index}.recipient_name`,
                                )}
                                className="w-full border border-gray-300 rounded-lg px-3 py-2 bg-white dark:bg-gray-800 focus:ring-2 focus:ring-blue-500 outline-none text-sm"
                                placeholder="Name"
                              />
                            </div>

                            <div>
                              <label className="block text-xs font-bold text-blue-700 dark:text-blue-300 uppercase mb-1">
                                Company Name
                              </label>
                              <input
                                {...form.register(
                                  `tickets.${index}.recipient_company`,
                                )}
                                className="w-full border border-gray-300 rounded-lg px-3 py-2 bg-white dark:bg-gray-800 focus:ring-2 focus:ring-blue-500 outline-none text-sm"
                                placeholder="Company Name"
                              />
                            </div>

                            <div>
                              <label className="block text-xs font-bold text-blue-700 dark:text-blue-300 uppercase mb-1">
                                Email Address
                              </label>
                              <input
                                {...form.register(
                                  `tickets.${index}.recipient_email`,
                                )}
                                className="w-full border border-gray-300 rounded-lg px-3 py-2 bg-white dark:bg-gray-800 focus:ring-2 focus:ring-blue-500 outline-none text-sm"
                                placeholder="Email"
                              />
                            </div>

                            <div>
                              <label className="block text-xs font-bold text-blue-700 dark:text-blue-300 uppercase mb-1">
                                Phone No
                              </label>
                              <input
                                {...form.register(
                                  `tickets.${index}.recipient_phone`,
                                )}
                                className="w-full border border-gray-300 rounded-lg px-3 py-2 bg-white dark:bg-gray-800 focus:ring-2 focus:ring-blue-500 outline-none text-sm"
                                placeholder="Phone"
                              />
                            </div>

                            <div>
                              <label className="block text-xs font-bold text-blue-700 dark:text-blue-300 uppercase mb-1">
                                Pincode
                              </label>
                              <input
                                {...form.register(
                                  `tickets.${index}.recipient_pincode`,
                                )}
                                className="w-full border border-gray-300 rounded-lg px-3 py-2 bg-white dark:bg-gray-800 focus:ring-2 focus:ring-blue-500 outline-none text-sm"
                                placeholder="Pincode"
                              />
                            </div>

                            <div className="md:col-span-4">
                              <label className="block text-xs font-bold text-blue-700 dark:text-blue-300 uppercase mb-1">
                                Delivery Address
                              </label>
                              <textarea
                                {...form.register(
                                  `tickets.${index}.recipient_address`,
                                )}
                                rows={2}
                                className="w-full border border-gray-300 rounded-lg px-3 py-2 bg-white dark:bg-gray-800 focus:ring-2 focus:ring-blue-500 outline-none text-sm"
                                placeholder="Full Address"
                              />
                            </div>

                            <div>
                              <label className="block text-xs font-bold text-blue-700 dark:text-blue-300 uppercase mb-1">
                                Country
                              </label>
                              <Controller
                                name={`tickets.${index}.recipient_country`}
                                control={form.control}
                                render={({ field }) => (
                                  <Combobox
                                    options={rowCountryOptions}
                                    value={field.value || ""}
                                    onChange={(val) => {
                                      field.onChange(val);
                                      form.setValue(
                                        `tickets.${index}.recipient_state_id`,
                                        "",
                                      );
                                      form.setValue(
                                        `tickets.${index}.recipient_state_name`,
                                        "",
                                      );
                                      form.setValue(
                                        `tickets.${index}.recipient_city`,
                                        "",
                                      );
                                    }}
                                    placeholder="Select Country"
                                    className="w-full"
                                  />
                                )}
                              />
                            </div>

                            <div>
                              <label className="block text-xs font-bold text-blue-700 dark:text-blue-300 uppercase mb-1">
                                State
                              </label>
                              <Controller
                                name={`tickets.${index}.recipient_state_id`}
                                control={form.control}
                                render={({ field }) => (
                                  <Combobox
                                    options={recipientStateOptions}
                                    value={field.value || ""}
                                    onChange={(val) => {
                                      field.onChange(val);
                                      const sName =
                                        recipientStateOptions.find(
                                          (s) => s.value === val,
                                        )?.label || "";
                                      form.setValue(
                                        `tickets.${index}.recipient_state_name`,
                                        sName,
                                      );
                                      form.setValue(
                                        `tickets.${index}.recipient_city`,
                                        "",
                                      );
                                    }}
                                    placeholder="Select State"
                                    className="w-full"
                                  />
                                )}
                              />
                            </div>

                            <div>
                              <label className="block text-xs font-bold text-blue-700 dark:text-blue-300 uppercase mb-1">
                                City
                              </label>
                              <Controller
                                name={`tickets.${index}.recipient_city`}
                                control={form.control}
                                render={({ field }) => (
                                  <Combobox
                                    options={recipientCityOptions}
                                    value={field.value || ""}
                                    onChange={field.onChange}
                                    placeholder="Select City"
                                    className="w-full"
                                  />
                                )}
                              />
                            </div>
                          </div>
                        </div>

                        {/* --- PART 2: BILL TO PARTY DETAILS --- */}
                        <div className="space-y-4 pt-4 border-t border-blue-100 dark:border-blue-800">
                          <div className="flex items-center gap-2 pb-2">
                            <div className="p-2 bg-blue-100 dark:bg-blue-900 rounded-lg">
                              <Info className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                            </div>
                            <h3 className="font-bold text-blue-900 dark:text-blue-100 uppercase tracking-tight">
                              Bill To Party Details
                            </h3>
                          </div>

                          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                            <div>
                              <label className="block text-xs font-bold text-blue-700 dark:text-blue-300 uppercase mb-1">
                                Billing Name
                              </label>
                              <input
                                {...form.register(`tickets.${index}.bill_name`)}
                                className="w-full border border-gray-300 rounded-lg px-3 py-2 bg-white dark:bg-gray-800 focus:ring-2 focus:ring-blue-500 outline-none text-sm"
                                placeholder="Name"
                              />
                            </div>

                            <div>
                              <label className="block text-xs font-bold text-blue-700 dark:text-blue-300 uppercase mb-1">
                                Company Name
                              </label>
                              <input
                                {...form.register(`tickets.${index}.bill_company`)}
                                className="w-full border border-gray-300 rounded-lg px-3 py-2 bg-white dark:bg-gray-800 focus:ring-2 focus:ring-blue-500 outline-none text-sm"
                                placeholder="Company Name"
                              />
                            </div>

                            <div>
                              <label className="block text-xs font-bold text-blue-700 dark:text-blue-300 uppercase mb-1">
                                Email Address
                              </label>
                              <input
                                {...form.register(`tickets.${index}.bill_email`)}
                                className="w-full border border-gray-300 rounded-lg px-3 py-2 bg-white dark:bg-gray-800 focus:ring-2 focus:ring-blue-500 outline-none text-sm"
                                placeholder="Email"
                              />
                            </div>

                            <div>
                              <label className="block text-xs font-bold text-blue-700 dark:text-blue-300 uppercase mb-1">
                                Phone No
                              </label>
                              <input
                                {...form.register(`tickets.${index}.bill_phone`)}
                                className="w-full border border-gray-300 rounded-lg px-3 py-2 bg-white dark:bg-gray-800 focus:ring-2 focus:ring-blue-500 outline-none text-sm"
                                placeholder="Phone"
                              />
                            </div>

                            <div>
                              <label className="block text-xs font-bold text-blue-700 dark:text-blue-300 uppercase mb-1">
                                Pincode
                              </label>
                              <input
                                {...form.register(`tickets.${index}.bill_pincode`)}
                                className="w-full border border-gray-300 rounded-lg px-3 py-2 bg-white dark:bg-gray-800 focus:ring-2 focus:ring-blue-500 outline-none text-sm"
                                placeholder="Pincode"
                              />
                            </div>

                            <div className="md:col-span-4">
                              <label className="block text-xs font-bold text-blue-700 dark:text-blue-300 uppercase mb-1">
                                Billing Address
                              </label>
                              <textarea
                                {...form.register(`tickets.${index}.bill_address`)}
                                rows={2}
                                className="w-full border border-gray-300 rounded-lg px-3 py-2 bg-white dark:bg-gray-800 focus:ring-2 focus:ring-blue-500 outline-none text-sm"
                                placeholder="Full Address"
                              />
                            </div>

                            <div>
                              <label className="block text-xs font-bold text-blue-700 dark:text-blue-300 uppercase mb-1">
                                Country
                              </label>
                              <Controller
                                name={`tickets.${index}.bill_country`}
                                control={form.control}
                                render={({ field }) => (
                                  <Combobox
                                    options={rowCountryOptions}
                                    value={field.value || ""}
                                    onChange={(val) => {
                                      field.onChange(val);
                                      form.setValue(
                                        `tickets.${index}.bill_state_id`,
                                        "",
                                      );
                                      form.setValue(
                                        `tickets.${index}.bill_state_name`,
                                        "",
                                      );
                                      form.setValue(
                                        `tickets.${index}.bill_city`,
                                        "",
                                      );
                                    }}
                                    placeholder="Select Country"
                                    className="w-full"
                                  />
                                )}
                              />
                            </div>

                            <div>
                              <label className="block text-xs font-bold text-blue-700 dark:text-blue-300 uppercase mb-1">
                                State
                              </label>
                              <Controller
                                name={`tickets.${index}.bill_state_id`}
                                control={form.control}
                                render={({ field }) => (
                                  <Combobox
                                    options={billStateOptions}
                                    value={field.value || ""}
                                    onChange={(val) => {
                                      field.onChange(val);
                                      const sName =
                                        billStateOptions.find(
                                          (s) => s.value === val,
                                        )?.label || "";
                                      form.setValue(
                                        `tickets.${index}.bill_state_name`,
                                        sName,
                                      );
                                      form.setValue(
                                        `tickets.${index}.bill_city`,
                                        "",
                                      );
                                    }}
                                    placeholder="Select State"
                                    className="w-full"
                                  />
                                )}
                              />
                            </div>

                            <div>
                              <label className="block text-xs font-bold text-blue-700 dark:text-blue-300 uppercase mb-1">
                                City
                              </label>
                              <Controller
                                name={`tickets.${index}.bill_city`}
                                control={form.control}
                                render={({ field }) => (
                                  <Combobox
                                    options={billCityOptions}
                                    value={field.value || ""}
                                    onChange={field.onChange}
                                    placeholder="Select City"
                                    className="w-full"
                                  />
                                )}
                              />
                            </div>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* PMN Specific Fields */}
                    {["PMN", "PMN-Customer-Query"].includes(currentTicketType) &&
                      ![
                        "Export-orders",
                        "Amazon-Exports",
                        "Exports-Exclusive",
                      ].includes(currentChannelType || "") && (
                        <div className="col-span-4 mt-4 p-6 bg-blue-50/50 dark:bg-blue-900/10 rounded-2xl border border-blue-100 dark:border-blue-800 space-y-6">
                          <div className="flex items-center gap-2 pb-2 border-b border-blue-100 dark:border-blue-800">
                            <div className="p-2 bg-blue-100 dark:bg-blue-900 rounded-lg">
                              <Info className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                            </div>
                            <h3 className="font-bold text-blue-900 dark:text-blue-100 uppercase tracking-tight">
                              Customer Details (PMN)
                            </h3>
                          </div>

                          {/* --- PART 1: CUSTOMER DETAILS --- */}
                          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                            <div>
                              <label className="block text-xs font-bold text-blue-700 dark:text-blue-300 uppercase mb-1">
                                Customer Name
                              </label>
                              <input
                                {...form.register(`tickets.${index}.customer_name`)}
                                className="w-full border border-gray-300 rounded-lg px-3 py-2 bg-white dark:bg-gray-800 focus:ring-2 focus:ring-blue-500 outline-none text-sm"
                                placeholder="Name"
                              />
                            </div>

                            <div>
                              <label className="block text-xs font-bold text-blue-700 dark:text-blue-300 uppercase mb-1">
                                Phone No
                              </label>
                              <input
                                {...form.register(
                                  `tickets.${index}.customer_phone`,
                                )}
                                className="w-full border border-gray-300 rounded-lg px-3 py-2 bg-white dark:bg-gray-800 focus:ring-2 focus:ring-blue-500 outline-none text-sm"
                                placeholder="Phone"
                              />
                              {form.formState.errors.tickets?.[index]
                                ?.customer_phone && (
                                  <p className="text-xs text-red-500 mt-1 font-bold">
                                    {
                                      form.formState.errors.tickets[index]
                                        .customer_phone?.message
                                    }
                                  </p>
                                )}
                            </div>

                            <div>
                              <label className="block text-xs font-bold text-blue-700 dark:text-blue-300 uppercase mb-1">
                                Pincode
                              </label>
                              <input
                                {...form.register(
                                  `tickets.${index}.customer_pincode`,
                                )}
                                className="w-full border border-gray-300 rounded-lg px-3 py-2 bg-white dark:bg-gray-800 focus:ring-2 focus:ring-blue-500 outline-none text-sm"
                                placeholder="Pincode"
                              />
                              {form.formState.errors.tickets?.[index]
                                ?.customer_pincode && (
                                  <p className="text-xs text-red-500 mt-1 font-bold">
                                    {
                                      form.formState.errors.tickets[index]
                                        .customer_pincode?.message
                                    }
                                  </p>
                                )}
                            </div>

                            <div>
                              <label className="block text-xs font-bold text-blue-700 dark:text-blue-300 uppercase mb-1">
                                State
                              </label>
                              <Controller
                                name={`tickets.${index}.shipped_to_state_id`}
                                control={form.control}
                                render={({ field }) => (
                                  <Combobox
                                    options={stateOptions}
                                    value={field.value || ""}
                                    onChange={(value) => {
                                      field.onChange(value);
                                      handleStateChange(value);
                                    }}
                                    placeholder="Select State"
                                    className="w-full"
                                  />
                                )}
                              />
                            </div>

                            <div className="md:col-span-3">
                              <label className="block text-xs font-bold text-blue-700 dark:text-blue-300 uppercase mb-1">
                                Full Address
                              </label>
                              <textarea
                                {...form.register(
                                  `tickets.${index}.customer_address`,
                                )}
                                rows={2}
                                className="w-full border border-gray-300 rounded-lg px-3 py-2 bg-white dark:bg-gray-800 focus:ring-2 focus:ring-blue-500 outline-none text-sm"
                                placeholder="Full Address"
                              />
                            </div>

                            <div>
                              <label className="block text-xs font-bold text-blue-700 dark:text-blue-300 uppercase mb-1">
                                City
                              </label>
                              <Controller
                                name={`tickets.${index}.shipped_to_city`}
                                control={form.control}
                                render={({ field }) => (
                                  <Combobox
                                    options={cityOptions}
                                    value={field.value || ""}
                                    onChange={field.onChange}
                                    placeholder="Select City"
                                    className="w-full"
                                  />
                                )}
                              />
                            </div>
                          </div>

                          {/* --- PART 2: MEDIA ATTACHMENTS (ADDED FOR PMN) --- */}
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4 border-t border-blue-100 dark:border-blue-800">
                            <div className="space-y-2">
                              <div className="flex justify-between items-center">
                                <label className="block text-sm font-bold text-gray-700 dark:text-gray-200">
                                  Reference Images
                                </label>
                                <span className="text-[10px] bg-gray-200 dark:bg-gray-700 text-gray-500 dark:text-gray-400 px-2 py-0.5 rounded-full uppercase">
                                  Optional
                                </span>
                              </div>
                              <label className="flex flex-col items-center justify-center w-full h-32 border-2 border-dashed border-blue-300 rounded-xl cursor-pointer bg-white dark:bg-gray-900 hover:bg-blue-50 transition-all group">
                                <Upload className="w-8 h-8 mb-2 text-blue-400 group-hover:scale-110 transition-transform" />
                                <p className="text-xs text-gray-500 font-medium text-center px-4">
                                  Upload multiple reference photos
                                </p>
                                <input
                                  type="file"
                                  multiple
                                  accept="image/*"
                                  className="hidden"
                                  onChange={(e) =>
                                    handleFileChange(
                                      index,
                                      "images",
                                      e.target.files,
                                    )
                                  }
                                />
                              </label>

                              {ticketFiles[index]?.images &&
                                ticketFiles[index].images!.length > 0 && (
                                  <div className="mt-2 flex flex-wrap gap-2">
                                    {ticketFiles[index].images?.map(
                                      (file, fIdx) => (
                                        <div
                                          key={fIdx}
                                          className="group relative text-[10px] bg-blue-100 dark:bg-blue-900 px-2 py-1 rounded border border-blue-200 dark:border-blue-800 truncate max-w-[120px] text-blue-700 dark:text-blue-300"
                                        >
                                          {file.name}
                                        </div>
                                      ),
                                    )}
                                  </div>
                                )}
                            </div>

                            <div className="space-y-2">
                              <div className="flex justify-between items-center">
                                <label className="block text-sm font-bold text-gray-700 dark:text-gray-200">
                                  Voice Instructions
                                </label>
                                <span className="text-[10px] bg-gray-200 dark:bg-gray-700 text-gray-500 dark:text-gray-400 px-2 py-0.5 rounded-full uppercase">
                                  Optional
                                </span>
                              </div>

                              <div className="flex flex-col items-center justify-center h-32 border-2 border-dashed border-gray-300 dark:border-gray-700 rounded-xl bg-white dark:bg-gray-900 relative">
                                <div className="flex items-center gap-4">
                                  <button
                                    type="button"
                                    onClick={() => startRecording(index)}
                                    className="p-4 bg-red-50 text-red-600 rounded-full hover:bg-red-100 active:scale-90 transition-all shadow-sm"
                                  >
                                    <Mic className="w-6 h-6" />
                                  </button>

                                  <div className="text-[11px] leading-tight text-gray-500">
                                    Record audio instructions <br />
                                    <span className="text-gray-400">or</span>{" "}
                                    <label
                                      htmlFor={`voice-upload-pmn-${index}`}
                                      className="text-blue-500 hover:underline cursor-pointer font-bold inline-block"
                                    >
                                      upload audio
                                    </label>
                                    <input
                                      id={`voice-upload-pmn-${index}`}
                                      type="file"
                                      accept="audio/*"
                                      className="hidden"
                                      onChange={(e) =>
                                        handleFileChange(
                                          index,
                                          "voice",
                                          e.target.files,
                                        )
                                      }
                                    />
                                  </div>
                                </div>
                              </div>
                            </div>
                          </div>
                        </div>
                      )}

                    {/* Customization Specific Fields: Optional Images & Voice */}
                    {["Customization", "Customization-Customer-Query"].includes(
                      currentTicketType,
                    ) && (
                        <div className="col-span-4 mt-4 p-6 bg-purple-50/50 dark:bg-purple-900/10 rounded-2xl border border-purple-100 dark:border-purple-800 space-y-6">
                          <div className="flex items-center gap-2 pb-2 border-b border-purple-100 dark:border-purple-800">
                            <div className="p-2 bg-purple-100 dark:bg-purple-900 rounded-lg">
                              <Info className="w-5 h-5 text-purple-600 dark:text-purple-400" />
                            </div>
                            <h3 className="font-bold text-purple-900 dark:text-purple-100 uppercase tracking-tight">
                              Customization & Delivery Details
                            </h3>
                          </div>

                          {/* --- PART 1: CUSTOMER DETAILS --- */}
                          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                            <div>
                              <label className="block text-xs font-bold text-purple-700 dark:text-purple-300 uppercase mb-1">
                                Customer Name
                              </label>
                              <input
                                {...form.register(`tickets.${index}.customer_name`)}
                                className="w-full border border-gray-300 rounded-lg px-3 py-2 bg-white dark:bg-gray-800 focus:ring-2 focus:ring-purple-500 outline-none text-sm"
                                placeholder="John Doe"
                              />
                            </div>

                            <div>
                              <label className="block text-xs font-bold text-purple-700 dark:text-purple-300 uppercase mb-1">
                                Phone No
                              </label>
                              <input
                                {...form.register(`tickets.${index}.customer_phone`)}
                                className="w-full border border-gray-300 rounded-lg px-3 py-2 bg-white dark:bg-gray-800 focus:ring-2 focus:ring-purple-500 outline-none text-sm"
                                placeholder="+91..."
                              />
                            </div>

                            <div>
                              <label className="block text-xs font-bold text-purple-700 dark:text-purple-300 uppercase mb-1">
                                Pincode
                              </label>
                              <input
                                {...form.register(
                                  `tickets.${index}.customer_pincode`,
                                )}
                                className="w-full border border-gray-300 rounded-lg px-3 py-2 bg-white dark:bg-gray-800 focus:ring-2 focus:ring-purple-500 outline-none text-sm"
                                placeholder="000000"
                              />
                            </div>

                            <div>
                              <label className="block text-xs font-bold text-purple-700 dark:text-purple-300 uppercase mb-1">
                                State
                              </label>
                              <Controller
                                name={`tickets.${index}.shipped_to_state_id`}
                                control={form.control}
                                render={({ field }) => (
                                  <Combobox
                                    options={stateOptions}
                                    value={field.value || ""}
                                    onChange={(value) => {
                                      field.onChange(value);
                                      handleStateChange(value);
                                    }}
                                    placeholder="Select State"
                                    className="w-full"
                                  />
                                )}
                              />
                            </div>

                            <div className="md:col-span-3">
                              <label className="block text-xs font-bold text-purple-700 dark:text-purple-300 uppercase mb-1">
                                Full Address
                              </label>
                              <textarea
                                {...form.register(
                                  `tickets.${index}.customer_address`,
                                )}
                                rows={2}
                                className="w-full border border-gray-300 rounded-lg px-3 py-2 bg-white dark:bg-gray-800 focus:ring-2 focus:ring-purple-500 outline-none text-sm"
                                placeholder="Street, Building, Landmark..."
                              />
                            </div>

                            <div>
                              <label className="block text-xs font-bold text-purple-700 dark:text-blue-300 uppercase mb-1">
                                City
                              </label>
                              <Controller
                                name={`tickets.${index}.shipped_to_city`}
                                control={form.control}
                                render={({ field }) => (
                                  <Combobox
                                    options={cityOptions}
                                    value={field.value || ""}
                                    onChange={field.onChange}
                                    placeholder="Select City"
                                    className="w-full"
                                  />
                                )}
                              />
                            </div>
                          </div>

                          {/* --- PART 2: OPTIONAL MEDIA ATTACHMENTS --- */}
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4 border-t border-purple-100 dark:border-purple-800">
                            <div className="space-y-2">
                              <div className="flex justify-between items-center">
                                <label className="block text-sm font-bold text-gray-700 dark:text-gray-200">
                                  Reference Images
                                </label>
                                <span className="text-[10px] bg-gray-200 dark:bg-gray-700 text-gray-500 dark:text-gray-400 px-2 py-0.5 rounded-full uppercase">
                                  Optional
                                </span>
                              </div>
                              <label className="flex flex-col items-center justify-center w-full h-32 border-2 border-dashed border-purple-300 rounded-xl cursor-pointer bg-white dark:bg-gray-900 hover:bg-purple-50 transition-all group">
                                <Upload className="w-8 h-8 mb-2 text-purple-400 group-hover:scale-110 transition-transform" />
                                <p className="text-xs text-gray-500 font-medium text-center px-4">
                                  Upload multiple reference photos
                                </p>
                                <input
                                  type="file"
                                  multiple
                                  accept="image/*"
                                  className="hidden"
                                  onChange={(e) =>
                                    handleFileChange(index, "images", e.target.files)
                                  }
                                />{" "}
                              </label>

                              {ticketFiles[index]?.images &&
                                ticketFiles[index].images!.length > 0 && (
                                  <div className="mt-2 flex flex-wrap gap-2">
                                    {ticketFiles[index].images?.map((file, fIdx) => (
                                      <div
                                        key={fIdx}
                                        className="group relative text-[10px] bg-purple-100 dark:bg-purple-900 px-2 py-1 rounded border border-purple-200 dark:border-purple-800 truncate max-w-[120px] text-purple-700 dark:text-purple-300"
                                      >
                                        {file.name}
                                      </div>
                                    ))}
                                  </div>
                                )}
                            </div>

                            <div className="space-y-2">
                              <div className="flex justify-between items-center">
                                <label className="block text-sm font-bold text-gray-700 dark:text-gray-200">
                                  Voice Instructions
                                </label>
                                <span className="text-[10px] bg-gray-200 dark:bg-gray-700 text-gray-500 dark:text-gray-400 px-2 py-0.5 rounded-full uppercase">
                                  Optional
                                </span>
                              </div>

                              <div className="flex flex-col items-center justify-center h-32 border-2 border-dashed border-gray-300 dark:border-gray-700 rounded-xl bg-white dark:bg-gray-900 relative">
                                <div className="flex items-center gap-4">
                                  {/* Mic Button */}
                                  <button
                                    type="button"
                                    onClick={() => startRecording(index)} // Calls the logic we discussed
                                    className="p-4 bg-red-50 text-red-600 rounded-full hover:bg-red-100 active:scale-90 transition-all shadow-sm"
                                  >
                                    <Mic className="w-6 h-6" />
                                  </button>

                                  <div className="text-[11px] leading-tight text-gray-500">
                                    Record audio instructions <br />
                                    <span className="text-gray-400">or</span>{" "}
                                    {/* The clickable label for uploading */}
                                    <label
                                      htmlFor={`voice-upload-${index}`}
                                      className="text-blue-500 hover:underline cursor-pointer font-bold inline-block"
                                    >
                                      upload audio
                                    </label>
                                    <input
                                      id={`voice-upload-${index}`}
                                      type="file"
                                      accept="audio/*"
                                      className="hidden"
                                      onChange={(e) =>
                                        handleFileChange(
                                          index,
                                          "voice",
                                          e.target.files,
                                        )
                                      }
                                    />
                                  </div>
                                </div>
                              </div>

                              {/* ✅ Indicator moved BELOW the upload box so it doesn't squash the buttons */}
                              {ticketFiles[index]?.voice && (
                                <div className="mt-2 flex items-center justify-between gap-1.5 text-[10px] text-green-600 dark:text-green-400 font-bold bg-green-50 dark:bg-green-900/20 px-3 py-2 rounded-lg border border-green-100 dark:border-green-800 animate-in fade-in slide-in-from-top-1">
                                  <div className="flex items-center gap-1.5">
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                    Attached: {ticketFiles[index].voice?.name}
                                  </div>
                                  {/* Option to remove the file if they uploaded the wrong one */}
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setTicketFiles((prev) => ({
                                        ...prev,
                                        [index]: { ...prev[index], voice: undefined },
                                      }))
                                    }
                                    className="text-red-500 hover:text-red-700"
                                  >
                                    <X className="w-3 h-3" />
                                  </button>
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                      )}
                  </div>

                  {/* ✅ NEW: Currency Dropdown (Visible only for Export-orders) */}
                  {[
                    "Export-orders",
                    "Amazon-Exports",
                    "Exports-Exclusive",
                  ].includes(currentChannelType || "") && (
                      <>
                        <div className="animate-in fade-in slide-in-from-top-1 mt-4 grid grid-cols-1 md:grid-cols-2 gap-4">
                          <div>
                            <label className="block text-sm font-medium text-gray-900 dark:text-white mb-1">
                              Order Currency *
                            </label>
                            <Controller
                              name={`tickets.${index}.currency`}
                              control={form.control}
                              render={({ field }) => (
                                <Combobox
                                  options={CURRENCY_TYPES}
                                  value={field.value || ""}
                                  onChange={field.onChange}
                                  placeholder="Select Currency"
                                  className="w-full border-orange-500" // Highlight to show importance
                                />
                              )}
                            />
                            <p className="text-[10px] text-zinc-500 mt-1 flex items-center gap-1">
                              <Info className="w-3 h-3" /> This will be used for Excel
                              generation.
                            </p>
                          </div>

                          <div className="space-y-2">
                            <label className="block text-sm font-medium text-gray-900 dark:text-white">
                              Courier Charges
                            </label>

                            <div className="relative">
                              <span className="absolute inset-y-0 left-0 pl-4 flex items-center text-gray-500 pointer-events-none font-medium">
                                {form.watch(`tickets.${index}.currency`) || "$"}
                              </span>

                              <input
                                {...form.register(`tickets.${index}.courier_charges`)}
                                type="number"
                                min="0"
                                step="0.1"
                                className="w-full pl-14 pr-4 py-3 border border-gray-300 rounded-xl bg-white text-gray-900
      dark:bg-gray-800 dark:border-gray-700 dark:text-white
      focus:ring-2 focus:ring-blue-500 focus:border-blue-500
      text-sm"
                                placeholder="0.00"
                              />
                            </div>
                          </div>
                        </div>

                        {/* ✅ NEW: SKU Items Section for Export-Orders */}
                        <div className="col-span-4 mt-6 p-6 bg-green-50/50 dark:bg-green-900/10 rounded-2xl border border-green-100 dark:border-green-800 space-y-4">
                          <div className="flex items-center justify-between pb-2 border-b border-green-100 dark:border-green-800">
                            <div className="flex items-center gap-2">
                              <div className="p-2 bg-green-100 dark:bg-green-900 rounded-lg">
                                <Plus className="w-5 h-5 text-green-600 dark:text-green-400" />
                              </div>
                              <h3 className="font-bold text-green-900 dark:text-green-100 uppercase tracking-tight">
                                Add SKUs (Items)
                              </h3>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                const currentItems =
                                  form.getValues(`tickets.${index}.export_items`) ||
                                  [];
                                form.setValue(`tickets.${index}.export_items`, [
                                  ...currentItems,
                                  { sku_id: 0, quantity: 1, price: 0 },
                                ]);
                              }}
                              className="bg-green-600 text-white px-3 py-1 rounded-md text-xs hover:bg-green-700 transition-colors"
                            >
                              + Add Item
                            </button>

                            {/* NEW: Import Excel Button */}
                            <label className="bg-white dark:bg-gray-800 border border-green-600 text-green-600 px-3 py-1 rounded-md text-xs hover:bg-green-50 dark:hover:bg-green-900/20 transition-colors cursor-pointer flex items-center gap-1">
                              <Upload className="w-3 h-3" />
                              Import Excel
                              <input
                                type="file"
                                accept=".xlsx, .xls, .csv"
                                className="hidden"
                                onChange={(e) => handleExcelUpload(e, index)}
                              />
                            </label>

                            {excelErrors[index]?.length > 0 && (
                              <div className="p-3 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-xl mb-4">
                                <p className="text-xs font-bold text-red-600 flex items-center gap-1">
                                  <AlertCircle className="w-3 h-3" />
                                  The following SKUs from your Excel were not found in
                                  the system:
                                </p>
                                <p className="text-[10px] text-red-500 mt-1">
                                  {excelErrors[index].join(", ")}
                                </p>
                              </div>
                            )}
                          </div>

                          <div className="space-y-3">
                            {(form.watch(`tickets.${index}.export_items`) || []).map(
                              (item: any, itemIdx: number) => {
                                const currencySymbol =
                                  form.watch(`tickets.${index}.currency`) || "$";
                                const qty =
                                  form.watch(
                                    `tickets.${index}.export_items.${itemIdx}.quantity`,
                                  ) || 0;
                                const price =
                                  form.watch(
                                    `tickets.${index}.export_items.${itemIdx}.price`,
                                  ) || 0;
                                const rowTotal = (qty * price).toFixed(2);

                                return (
                                  <div
                                    key={itemIdx}
                                    className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end bg-white dark:bg-gray-800 p-3 rounded-xl border border-gray-100 dark:border-gray-700 shadow-sm"
                                  >
                                    <div className="md:col-span-5">
                                      <label className="block text-[10px] font-bold text-gray-500 uppercase mb-1">
                                        SKU *
                                      </label>
                                      <Controller
                                        name={`tickets.${index}.export_items.${itemIdx}.sku_id`}
                                        control={form.control}
                                        render={({ field }) => (
                                          <Combobox
                                            options={skuOptions}
                                            value={String(field.value || "")}
                                            onChange={(val) =>
                                              field.onChange(Number(val))
                                            }
                                            placeholder="Search SKU..."
                                            className="w-full h-9 text-xs"
                                          />
                                        )}
                                      />
                                    </div>

                                    <div className="md:col-span-2">
                                      <label className="block text-[10px] font-bold text-gray-500 uppercase mb-1">
                                        Qty *
                                      </label>
                                      <input
                                        {...form.register(
                                          `tickets.${index}.export_items.${itemIdx}.quantity`,
                                        )}
                                        type="number"
                                        min="1"
                                        className="w-full border border-gray-300 rounded-lg px-3 py-1.5 bg-white dark:bg-gray-700 text-xs focus:ring-1 focus:ring-green-500 outline-none"
                                      />
                                    </div>

                                    <div className="md:col-span-2">
                                      <label className="block text-[10px] font-bold text-gray-500 uppercase mb-1">
                                        Price ({currencySymbol}) *
                                      </label>
                                      <input
                                        {...form.register(
                                          `tickets.${index}.export_items.${itemIdx}.price`,
                                        )}
                                        type="number"
                                        step="0.01"
                                        className="w-full border border-gray-300 rounded-lg px-3 py-1.5 bg-white dark:bg-gray-700 text-xs focus:ring-1 focus:ring-green-500 outline-none"
                                      />
                                    </div>

                                    <div className="md:col-span-2 text-right">
                                      <label className="block text-[10px] font-bold text-gray-500 uppercase mb-1">
                                        Total
                                      </label>
                                      <div className="text-sm font-bold text-gray-900 dark:text-white px-2 py-1.5">
                                        {currencySymbol}
                                        {rowTotal}
                                      </div>
                                    </div>

                                    <div className="md:col-span-1 flex justify-center">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          const currentItems =
                                            form.getValues(
                                              `tickets.${index}.export_items`,
                                            ) || [];
                                          const newItems = currentItems.filter(
                                            (_: any, i: number) => i !== itemIdx,
                                          );
                                          form.setValue(
                                            `tickets.${index}.export_items`,
                                            newItems,
                                          );
                                        }}
                                        className="p-2 text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-lg transition-colors"
                                      >
                                        <X className="w-4 h-4" />
                                      </button>
                                    </div>
                                  </div>
                                );
                              },
                            )}

                            {/* Summary Section */}
                            <div className="mt-4 pt-4 border-t border-green-100 dark:border-green-800 flex justify-end">
                              <div className="bg-white dark:bg-gray-800 p-4 rounded-xl border border-green-200 dark:border-green-800 shadow-sm min-w-[250px]">
                                <div className="flex justify-between text-xs text-gray-500 mb-1">
                                  <span>Items Total:</span>
                                  <span>
                                    {(
                                      form.watch(`tickets.${index}.export_items`) ||
                                      []
                                    )
                                      .reduce(
                                        (acc: number, item: any) =>
                                          acc + item.quantity * item.price,
                                        0,
                                      )
                                      .toFixed(2)}
                                  </span>
                                </div>
                                <div className="flex justify-between text-xs text-gray-500 mb-2">
                                  <span>Courier Charges:</span>
                                  <span>
                                    {parseFloat(
                                      form.watch(
                                        `tickets.${index}.courier_charges`,
                                      ) || "0",
                                    ).toFixed(2)}
                                  </span>
                                </div>
                                <div className="flex justify-between text-sm font-black text-green-700 dark:text-green-400 border-t border-gray-100 dark:border-gray-700 pt-2">
                                  <span>GRAND TOTAL:</span>
                                  <span>
                                    {form.watch(`tickets.${index}.currency`) || "$"}
                                    {(
                                      (
                                        form.watch(`tickets.${index}.export_items`) ||
                                        []
                                      ).reduce(
                                        (acc: number, item: any) =>
                                          acc + item.quantity * item.price,
                                        0,
                                      ) +
                                      parseFloat(
                                        form.watch(
                                          `tickets.${index}.courier_charges`,
                                        ) || "0",
                                      )
                                    ).toFixed(2)}
                                  </span>
                                </div>
                              </div>
                            </div>
                          </div>
                        </div>
                      </>
                    )}

                  {/* Add/Remove Buttons */}
                  <div className="flex justify-end mt-4">
                    {index === fields.length - 1 ? (
                      <button
                        type="button"
                        onClick={handleAdd}
                        className="bg-green-600 text-white px-3 py-1 rounded-md text-sm hover:bg-green-700 transition-colors duration-200"
                      >
                        Add Ticket +
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => remove(index)}
                        className="bg-red-600 text-white px-3 py-1 rounded-md text-sm hover:bg-red-700 transition-colors duration-200"
                      >
                        Remove Ticket -
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          );
        })}

        {/* Submit Button */}
        <div className="mt-8 flex justify-center">
          <button
            type="submit"
            disabled={isSubmitting}
            className={`font-semibold px-8 py-3 rounded-md transition-colors duration-200 flex items-center justify-center ${isSubmitting
                ? "bg-blue-800 cursor-not-allowed text-gray-400"
                : "bg-blue-600 text-white hover:bg-blue-700"
              }`}
          >
            {isSubmitting ? (
              <>
                <svg
                  className="animate-spin -ml-1 mr-3 h-5 w-5 text-white"
                  xmlns="http://www.w3.org/2000/svg"
                  fill="none"
                  viewBox="0 0 24 24"
                >
                  <circle
                    className="opacity-25"
                    cx="12"
                    cy="12"
                    r="10"
                    stroke="currentColor"
                    strokeWidth="4"
                  />
                  <path
                    className="opacity-75"
                    fill="currentColor"
                    d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0
                    3.042 1.135 5.824 3 7.938l3-2.647z"
                  />
                </svg>
                Submitting...
              </>
            ) : (
              "Submit All Tickets"
            )}
          </button>
        </div>
      </div>
    </form>
  );
}
