"use client";

import { useEffect, useState, useMemo } from "react";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { toast } from "sonner";
import { ArrowLeft, Send, Save, CheckCircle, Clock, AlertCircle, Upload, Image as ImageIcon, XCircle, Eye } from "lucide-react";
import { useParams, useRouter } from "next/navigation";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { NpdTicketServices } from "@/middleware/services/project-house/NpdTicketServices";
import Link from "next/link";
import useStore from "@/stores/authStore";
import { Dialog, DialogContent } from "@/components/ui/dialog";

const DELIVERABLES = [
  "Packaging Box", "Product Label", "Container Label", 
  "Website PDP Images", "Marketplace PDP Images",
  "Website PDP Written Content", "Marketplace Listing Content", "Amazon A+ Content",
  "Meta Description", "Banner", "Social Media Assets", "Other"
];

const schema = z.object({
  deliverable_type: z.array(z.string()).optional(),
  objective_type: z.string().optional(),
  objective_detail: z.string().optional(),
  product_name: z.string().min(1, "Product name is required"),
  sku_code: z.string().min(1, "SKU code is required"),
  category: z.string().optional(),
  variant: z.string().optional(),
  mrp_size: z.string().optional(),
  target_audience: z.string().optional(),
  audience_insights: z.string().optional(),
  features_usp: z.string().optional(),
  mandatory_info: z.string().optional(),
  design_direction: z.string().optional(),
  reference_links: z.string().optional(),
  reference_images: z.array(z.any()).optional(),
  design_type: z.string().optional(),
  packaging_type: z.string().optional(),
  container_label_type: z.string().optional(),
  dimensions: z.string().min(1, "Dimensions are required"),
  printing_details: z.string().optional(),
  pdp_image_req: z.string().optional(),
  amazon_a_plus_req: z.string().optional(),
  tone_of_voice: z.string().optional(),
  seo_keywords: z.string().optional(),
  meta_description: z.string().optional(),
  deliverables_needed: z.string().optional(),
  deadline: z.string().min(1, "Deadline is required"),
  priority_level: z.string().min(1, "Priority level is required"),
  additional_context: z.string().optional(),
  other_deliverable: z.string().optional(),
});

type BriefFormType = z.infer<typeof schema>;

export default function CreateCreativeBriefPage() {
  const params = useParams();
  const router = useRouter();
  const queryClient = useQueryClient();
  const ticketId = Number(params.id);
  const user = useStore((state) => state.user);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isDrafting, setIsDrafting] = useState(false);
  const [isUploadingRefImages, setIsUploadingRefImages] = useState(false);
  const [activePreviewImage, setActivePreviewImage] = useState<{ url: string; name?: string } | null>(null);

  // Fetch ticket details
  const { data: ticketRes, isLoading: isTicketLoading } = useQuery({
    queryKey: ["npd-ticket", ticketId],
    queryFn: () => NpdTicketServices.getNpdTicketDetails(ticketId),
    enabled: !!ticketId,
  });
  const ticket = ticketRes?.data || ticketRes;

  // Fetch existing brief draft
  const { data: briefRes, isLoading: isBriefLoading } = useQuery({
    queryKey: ["creative-brief", ticketId],
    queryFn: () => NpdTicketServices.getCreativeBrief(ticketId),
    enabled: !!ticketId,
  });
  const existingBrief = briefRes?.data || briefRes;

  const {
    register,
    handleSubmit,
    control,
    setValue,
    watch,
    formState: { errors, isValid },
    reset,
  } = useForm<BriefFormType>({
    resolver: zodResolver(schema),
    mode: "onChange",
    defaultValues: {
      deliverable_type: [],
      objective_type: "",
      objective_detail: "",
      product_name: "",
      sku_code: "",
      category: "",
      variant: "",
      mrp_size: "",
      target_audience: "",
      audience_insights: "",
      features_usp: "",
      mandatory_info: "",
      design_direction: "",
      reference_links: "",
      reference_images: [],
      design_type: "",
      packaging_type: "",
      container_label_type: "",
      dimensions: "",
      printing_details: "",
      pdp_image_req: "",
      amazon_a_plus_req: "",
      tone_of_voice: "",
      seo_keywords: "",
      meta_description: "",
      deliverables_needed: "",
      deadline: "",
      priority_level: "",
      additional_context: "",
      other_deliverable: "",
    },
  });

  const formValues = watch();

  useEffect(() => {
    if (ticket && !existingBrief) {
      if (!formValues.deadline && ticket.deadline) {
        setValue("deadline", ticket.deadline.split("T")[0]);
      }
    }
  }, [ticket, existingBrief, setValue, formValues.deadline]);

  useEffect(() => {
    if (existingBrief) {
      reset({
        deliverable_type: existingBrief.deliverable_type || [],
        objective_type: existingBrief.objective_type || "",
        objective_detail: existingBrief.objective_detail || "",
        product_name: existingBrief.product_name || "",
        sku_code: existingBrief.sku_code || "",
        category: existingBrief.category || "",
        variant: existingBrief.variant || "",
        mrp_size: existingBrief.mrp_size || "",
        target_audience: existingBrief.target_audience || "",
        audience_insights: existingBrief.audience_insights || "",
        features_usp: existingBrief.features_usp || "",
        mandatory_info: existingBrief.mandatory_info || "",
        design_direction: existingBrief.design_direction || "",
        reference_links: existingBrief.reference_links || "",
        reference_images: existingBrief.reference_images || [],
        design_type: existingBrief.design_type || "",
        packaging_type: existingBrief.packaging_type || "",
        container_label_type: existingBrief.container_label_type || "",
        dimensions: existingBrief.dimensions || "",
        printing_details: existingBrief.printing_details || "",
        pdp_image_req: existingBrief.pdp_image_req || "",
        amazon_a_plus_req: existingBrief.amazon_a_plus_req || "",
        tone_of_voice: existingBrief.tone_of_voice || "",
        seo_keywords: existingBrief.seo_keywords || "",
        meta_description: existingBrief.meta_description || "",
        deliverables_needed: existingBrief.deliverables_needed || "",
        deadline: existingBrief.deadline ? existingBrief.deadline.split("T")[0] : (ticket?.deadline?.split("T")[0] || ""),
        priority_level: existingBrief.priority_level || "",
        additional_context: existingBrief.additional_context || "",
        other_deliverable: existingBrief.deliverable_type?.find((d: string) => !DELIVERABLES.includes(d)) || "",
      });
    }
  }, [existingBrief, reset, ticket]);

  // Section Progress Calculation
  const sectionsProgress = useMemo(() => {
    return {
      deliverable_type: (formValues.deliverable_type?.length || 0) > 0,
      objective: !!(formValues.objective_type || formValues.objective_detail),
      product_info: !!(formValues.product_name && formValues.sku_code),
      target_audience: !!(formValues.target_audience || formValues.audience_insights),
      key_comm: !!(formValues.features_usp || formValues.mandatory_info),
      creative_brief: !!(formValues.design_direction || formValues.reference_links || (formValues.reference_images && formValues.reference_images.length > 0) || formValues.design_type),
      packaging: !!(formValues.dimensions),
      pdp_req: !!(formValues.pdp_image_req || formValues.amazon_a_plus_req),
      written_content: !!(formValues.tone_of_voice || formValues.seo_keywords || formValues.meta_description),
      deliverables_needed: !!formValues.deliverables_needed,
      timelines: !!(formValues.deadline && formValues.priority_level),
      additional_context: !!formValues.additional_context,
    };
  }, [formValues]);

  const sectionsList = [
    { id: "deliverable_type", label: "1. Deliverable Type" },
    { id: "objective", label: "2. Objective" },
    { id: "product_info", label: "3. Product Information" },
    { id: "target_audience", label: "4. Target Audience (TG)" },
    { id: "key_comm", label: "5. Key Communication" },
    { id: "creative_brief", label: "6. Creative Brief" },
    { id: "packaging", label: "7. Packaging Details" },
    { id: "pdp_req", label: "8. PDP / Creative Requirements" },
    { id: "written_content", label: "9. Written Content Requirements" },
    { id: "deliverables_needed", label: "10. Deliverables Needed" },
    { id: "timelines", label: "11. Timelines" },
    { id: "additional_context", label: "12. Additional Context" },
  ];

  const handleUploadRefImages = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    setIsUploadingRefImages(true);
    const toastId = toast.loading(`Uploading ${files.length} reference image(s)...`);
    try {
      const formData = new FormData();
      for (let i = 0; i < files.length; i++) {
        formData.append("files", files[i]);
      }
      const res = await NpdTicketServices.uploadCreativeBriefReferenceImage(ticketId, formData);
      const uploaded = res?.files || (res?.url ? [{ url: res.url, name: "Reference Image" }] : []);
      const current = formValues.reference_images || [];
      setValue("reference_images", [...current, ...uploaded]);
      toast.success(`Attached ${uploaded.length} reference image(s)!`, { id: toastId });
    } catch (err: any) {
      toast.error(err.message || "Failed to upload reference image(s)", { id: toastId });
    } finally {
      setIsUploadingRefImages(false);
      e.target.value = "";
    }
  };

  const handleSave = async (data: BriefFormType, isDraft: boolean) => {
    if (isDraft) setIsDrafting(true);
    else setIsSubmitting(true);

    let finalDeliverables = [...(data.deliverable_type || [])];
    if (finalDeliverables.includes("Other") && data.other_deliverable) {
      finalDeliverables = finalDeliverables.filter(d => d !== "Other");
      finalDeliverables.push(data.other_deliverable);
    }

    const payload = {
      ...data,
      deliverable_type: finalDeliverables,
      status: isDraft ? "Draft" : "Submitted"
    };
    
    // remove the extra field
    delete (payload as any).other_deliverable;

    try {
      await NpdTicketServices.createOrUpdateCreativeBrief(ticketId, payload);
      toast.success(`Creative brief ${isDraft ? 'saved as draft' : 'submitted'} successfully!`);
      queryClient.invalidateQueries({ queryKey: ["creative-brief", ticketId] });
      if (!isDraft) {
        router.push(`/project-house/npd-tickets/${ticketId}`);
      }
    } catch (err: any) {
      toast.error(err.message || "Failed to save creative brief");
    } finally {
      setIsDrafting(false);
      setIsSubmitting(false);
    }
  };

  const onDraft = () => {
    handleSave(formValues as BriefFormType, true);
  };

  if (isTicketLoading || isBriefLoading) return <div className="p-12 text-center">Loading...</div>;

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-black transition-colors duration-300">
      <div className="max-w-[1600px] mx-auto p-4 md:p-8 lg:p-10 space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <div className="flex items-center gap-2 mb-2">
              <Link
                href={`/project-house/npd-tickets/${ticketId}`}
                className="flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-900 dark:hover:text-white transition-colors"
              >
                <ArrowLeft size={16} /> Back to Ticket
              </Link>
            </div>
            <h1 className="text-2xl md:text-3xl font-black text-gray-900 dark:text-white">
              Create Content + Creative Brief
            </h1>
            <p className="text-xs text-gray-500 mt-1">
              Ticket #{ticketId} • {ticket?.project_name}
            </p>
          </div>
          
          <div className="flex gap-3">
            <button
              type="button"
              onClick={onDraft}
              disabled={isDrafting || isSubmitting}
              className="px-5 py-2.5 border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200 rounded-xl font-bold text-sm shadow-sm hover:bg-gray-50 dark:hover:bg-gray-700 transition-all disabled:opacity-50"
            >
              {isDrafting ? "Saving..." : "Save as Draft"}
            </button>
            <button
              onClick={handleSubmit((d) => handleSave(d, false))}
              disabled={isSubmitting}
              className="bg-purple-600 hover:bg-purple-700 text-white px-6 py-2.5 rounded-xl font-bold text-sm shadow-md transition-all disabled:opacity-50"
            >
              {isSubmitting ? "Submitting..." : "Submit Brief"}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-4 gap-6 relative">
          {/* Main Form Area */}
          <div className="lg:col-span-3 space-y-6 pb-20">
            <form id="brief-form" className="space-y-6">
              
              {/* Row 1 */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {/* Deliverable Type */}
                <div className="bg-white dark:bg-gray-900 p-6 rounded-2xl shadow-sm border border-gray-200 dark:border-gray-800">
                  <h3 className="font-extrabold text-gray-900 dark:text-white mb-1">1. Deliverable Type</h3>
                  <p className="text-xs text-gray-500 mb-4">Select all applicable deliverables for this brief.</p>
                  
                  <div className="grid grid-cols-2 xl:grid-cols-3 gap-2">
                    <Controller
                      name="deliverable_type"
                      control={control}
                      render={({ field }) => (
                        <>
                          {DELIVERABLES.map((item) => {
                            const isChecked = field.value?.includes(item);
                            return (
                              <label key={item} className={`flex items-center gap-2 p-2.5 rounded-xl border cursor-pointer transition-all text-xs font-semibold ${isChecked ? 'bg-purple-50 border-purple-300 text-purple-700 dark:bg-purple-900/30 dark:border-purple-700 dark:text-purple-300' : 'bg-gray-50 border-gray-200 text-gray-600 hover:bg-gray-100 dark:bg-gray-800 dark:border-gray-700 dark:text-gray-400 dark:hover:bg-gray-750'}`}>
                                <input
                                  type="checkbox"
                                  className="hidden"
                                  checked={isChecked}
                                  onChange={(e) => {
                                    const checked = e.target.checked;
                                    if (checked) {
                                      field.onChange([...(field.value || []), item]);
                                    } else {
                                      field.onChange((field.value || []).filter((v: string) => v !== item));
                                    }
                                  }}
                                />
                                {isChecked && <CheckCircle size={14} />}
                                <span>{item}</span>
                              </label>
                            );
                          })}
                        </>
                      )}
                    />
                  </div>
                  {formValues.deliverable_type?.includes("Other") && (
                    <div className="mt-3">
                      <input
                        {...register("other_deliverable")}
                        placeholder="Please specify"
                        className="w-full bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-gray-900 dark:text-white text-sm outline-none"
                      />
                    </div>
                  )}
                </div>

                {/* Objective */}
                <div className="bg-white dark:bg-gray-900 p-6 rounded-2xl shadow-sm border border-gray-200 dark:border-gray-800">
                  <h3 className="font-extrabold text-gray-900 dark:text-white mb-1">2. Objective</h3>
                  <p className="text-xs text-gray-500 mb-4">What is the purpose of this content?</p>
                  
                  <div className="space-y-4">
                    <select
                      {...register("objective_type")}
                      className="w-full bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2.5 text-gray-900 dark:text-white text-sm outline-none"
                    >
                      <option value="">Select objective</option>
                      <option value="Launch">New Launch</option>
                      <option value="Revamp">Product Revamp</option>
                      <option value="Campaign">Marketing Campaign</option>
                      <option value="Listing">Marketplace Listing</option>
                      <option value="Other">Other</option>
                    </select>

                    <p className="text-xs font-bold text-gray-400">Or describe in detail</p>
                    <textarea
                      {...register("objective_detail")}
                      rows={5}
                      className="w-full bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-gray-900 dark:text-white text-sm outline-none resize-none"
                      placeholder="Write the purpose / goal of this content..."
                    />
                  </div>
                </div>
              </div>

              {/* Row 2 */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                {/* Product Information */}
                <div className="bg-white dark:bg-gray-900 p-6 rounded-2xl shadow-sm border border-gray-200 dark:border-gray-800 space-y-4">
                  <h3 className="font-extrabold text-gray-900 dark:text-white mb-2">3. Product Information</h3>
                  
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-gray-700 dark:text-gray-300">Product Name <span className="text-red-500">*</span></label>
                    <input {...register("product_name")} placeholder="Enter product name" className="w-full bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-gray-900 dark:text-white text-sm outline-none" />
                    {errors.product_name && <p className="text-red-500 text-[10px]">{errors.product_name.message}</p>}
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-gray-700 dark:text-gray-300">SKU Code <span className="text-red-500">*</span></label>
                    <input {...register("sku_code")} placeholder="Enter SKU code" className="w-full bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-gray-900 dark:text-white text-sm outline-none" />
                    {errors.sku_code && <p className="text-red-500 text-[10px]">{errors.sku_code.message}</p>}
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-gray-700 dark:text-gray-300">Category</label>
                    <select {...register("category")} className="w-full bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-gray-900 dark:text-white text-sm outline-none">
                      <option value="">Select category</option>
                      <option value="Hair Care">Hair Care</option>
                      <option value="Skin Care">Skin Care</option>
                      <option value="Accessories">Accessories</option>
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-gray-700 dark:text-gray-300">Variant / Fragrance / Shade</label>
                    <input {...register("variant")} placeholder="Enter variant" className="w-full bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-gray-900 dark:text-white text-sm outline-none" />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-gray-700 dark:text-gray-300">MRP / Size (if applicable)</label>
                    <input {...register("mrp_size")} placeholder="Enter MRP / Size" className="w-full bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-gray-900 dark:text-white text-sm outline-none" />
                  </div>
                </div>

                {/* Target Audience */}
                <div className="bg-white dark:bg-gray-900 p-6 rounded-2xl shadow-sm border border-gray-200 dark:border-gray-800 space-y-4">
                  <h3 className="font-extrabold text-gray-900 dark:text-white mb-2">4. Target Audience (TG)</h3>
                  
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-gray-700 dark:text-gray-300">Describe your target audience</label>
                    <textarea {...register("target_audience")} rows={5} placeholder="e.g. Women 18-35, Gen Z, Premium shoppers" className="w-full bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-gray-900 dark:text-white text-sm outline-none resize-none" />
                  </div>

                  <div className="space-y-1.5 mt-4">
                    <label className="text-xs font-bold text-gray-700 dark:text-gray-300">Audience Insights (Optional)</label>
                    <textarea {...register("audience_insights")} rows={5} placeholder="Add additional insights about your audience" className="w-full bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-gray-900 dark:text-white text-sm outline-none resize-none" />
                  </div>
                </div>

                {/* Key Communication */}
                <div className="bg-white dark:bg-gray-900 p-6 rounded-2xl shadow-sm border border-gray-200 dark:border-gray-800 space-y-4">
                  <h3 className="font-extrabold text-gray-900 dark:text-white mb-2">5. Key Communication</h3>
                  
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-gray-700 dark:text-gray-300">Features / USP / Claims to Highlight</label>
                    <textarea {...register("features_usp")} rows={5} placeholder="List key features / USPs / claims" className="w-full bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-gray-900 dark:text-white text-sm outline-none resize-none" />
                  </div>

                  <div className="space-y-1.5 mt-4">
                    <label className="text-xs font-bold text-gray-700 dark:text-gray-300">Mandatory Information</label>
                    <textarea {...register("mandatory_info")} rows={5} placeholder="List mandatory details to be included" className="w-full bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-gray-900 dark:text-white text-sm outline-none resize-none" />
                  </div>
                </div>
              </div>

              {/* Row 3 */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                {/* Creative Brief */}
                <div className="bg-white dark:bg-gray-900 p-6 rounded-2xl shadow-sm border border-gray-200 dark:border-gray-800 space-y-4">
                  <h3 className="font-extrabold text-gray-900 dark:text-white mb-2">6. Creative Brief</h3>
                  
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-gray-700 dark:text-gray-300">Design Direction / Mood</label>
                    <textarea {...register("design_direction")} rows={3} placeholder="e.g. Luxury minimal, Playful, Editorial" className="w-full bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-gray-900 dark:text-white text-sm outline-none resize-none" />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-gray-700 dark:text-gray-300">References / Inspiration Links</label>
                    <textarea {...register("reference_links")} rows={3} placeholder="Paste links (Pinterest, Drive, etc.)" className="w-full bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-gray-900 dark:text-white text-sm outline-none resize-none" />
                  </div>

                  {/* Reference Images Dropzone & Thumbnails */}
                  <div className="space-y-2 pt-2 border-t border-gray-100 dark:border-gray-800">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-bold text-gray-700 dark:text-gray-300 flex items-center gap-1.5">
                        <ImageIcon size={14} className="text-purple-500" />
                        <span>Reference / Inspiration Images</span>
                      </label>
                      <span className="text-[10px] font-bold text-purple-600 dark:text-purple-400 bg-purple-50 dark:bg-purple-950/40 px-2 py-0.5 rounded-full border border-purple-200 dark:border-purple-800">
                        {formValues.reference_images?.length || 0} attached
                      </span>
                    </div>

                    <div className="border-2 border-dashed border-gray-200 dark:border-gray-700 hover:border-purple-400 dark:hover:border-purple-600 rounded-xl p-3 bg-gray-50/50 dark:bg-gray-800/20 text-center transition-all">
                      <div className="flex flex-col items-center justify-center gap-1">
                        <p className="text-[11px] text-gray-500 dark:text-gray-400 font-medium">
                          Upload visual mood references, benchmark photos, or sketches
                        </p>
                        <label className="cursor-pointer inline-flex items-center gap-1.5 bg-purple-600 hover:bg-purple-700 text-white px-3 py-1.5 rounded-lg text-xs font-bold shadow-xs active:scale-95 transition-all mt-1">
                          <Upload size={12} />
                          <span>{isUploadingRefImages ? "Uploading..." : "Attach Reference Images"}</span>
                          <input
                            type="file"
                            multiple
                            accept="image/*"
                            className="hidden"
                            onChange={handleUploadRefImages}
                            disabled={isUploadingRefImages}
                          />
                        </label>
                      </div>
                    </div>

                    {formValues.reference_images && formValues.reference_images.length > 0 && (
                      <div className="flex items-center gap-2 flex-wrap pt-1 max-h-36 overflow-y-auto p-1.5 bg-gray-50 dark:bg-gray-800/40 rounded-xl border border-gray-200 dark:border-gray-700">
                        {formValues.reference_images.map((img: any, idx: number) => {
                          const imgUrl = typeof img === "string" ? img : img?.url;
                          const imgName = typeof img === "string" ? `Ref Image ${idx + 1}` : (img?.name || `Ref Image ${idx + 1}`);
                          return (
                            <div
                              key={idx}
                              className="relative group w-14 h-14 rounded-lg overflow-hidden border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 shrink-0 shadow-xs"
                            >
                              <img
                                src={imgUrl}
                                alt={imgName}
                                className="w-full h-full object-cover cursor-pointer hover:scale-105 transition-transform"
                                onClick={() => setActivePreviewImage({ url: imgUrl, name: imgName })}
                                title="Click to view full preview"
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  const current = formValues.reference_images || [];
                                  setValue(
                                    "reference_images",
                                    current.filter((_, i) => i !== idx)
                                  );
                                }}
                                className="absolute top-0.5 right-0.5 bg-rose-600 hover:bg-rose-700 text-white rounded-full p-0.5 opacity-90 hover:opacity-100 shadow-md transition-all"
                                title="Remove image"
                              >
                                <XCircle size={12} />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-gray-700 dark:text-gray-300">Design Type</label>
                    <select {...register("design_type")} className="w-full bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-gray-900 dark:text-white text-sm outline-none">
                      <option value="">Select design type</option>
                      <option value="Graphic">Graphic</option>
                      <option value="Photography">Photography</option>
                      <option value="Video">Video</option>
                      <option value="3D">3D Render</option>
                    </select>
                  </div>
                </div>

                {/* Packaging Details */}
                <div className="bg-white dark:bg-gray-900 p-6 rounded-2xl shadow-sm border border-gray-200 dark:border-gray-800 space-y-4">
                  <h3 className="font-extrabold text-gray-900 dark:text-white mb-1">7. Packaging Details</h3>
                  <p className="text-[10px] text-gray-500 mb-2">(Fill only if packaging/design work is required)</p>

                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-gray-700 dark:text-gray-300">Packaging Type</label>
                    <select {...register("packaging_type")} className="w-full bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-gray-900 dark:text-white text-sm outline-none">
                      <option value="">Select packaging type</option>
                      <option value="Mono Carton">Mono Carton</option>
                      <option value="Tube">Tube</option>
                      <option value="Bottle">Bottle</option>
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-gray-700 dark:text-gray-300">Container Label Type</label>
                    <select {...register("container_label_type")} className="w-full bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-gray-900 dark:text-white text-sm outline-none">
                      <option value="">Select label type</option>
                      <option value="Sticker">Sticker Label</option>
                      <option value="Shrink Sleeve">Shrink Sleeve</option>
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-gray-700 dark:text-gray-300">Packaging / Container Dimensions <span className="text-red-500">*</span></label>
                    <input {...register("dimensions")} placeholder="Enter dimensions L x W x H in mm" className="w-full bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-gray-900 dark:text-white text-sm outline-none" />
                    {errors.dimensions && <p className="text-red-500 text-[10px]">{errors.dimensions.message}</p>}
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-gray-700 dark:text-gray-300">Printing / Finish Details</label>
                    <input {...register("printing_details")} placeholder="e.g. Matte lamination, Foiling" className="w-full bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-gray-900 dark:text-white text-sm outline-none" />
                  </div>
                </div>

                {/* PDP / Creative Requirements */}
                <div className="bg-white dark:bg-gray-900 p-6 rounded-2xl shadow-sm border border-gray-200 dark:border-gray-800 space-y-4">
                  <h3 className="font-extrabold text-gray-900 dark:text-white mb-2">8. PDP / Creative Requirements</h3>
                  
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-gray-700 dark:text-gray-300">PDP Image Requirements</label>
                    <textarea {...register("pdp_image_req")} rows={5} placeholder="List PDP image requirements" className="w-full bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-gray-900 dark:text-white text-sm outline-none resize-none" />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-gray-700 dark:text-gray-300">Amazon A+ / Marketplace Requirements</label>
                    <textarea {...register("amazon_a_plus_req")} rows={5} placeholder="List A+ content requirements" className="w-full bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-gray-900 dark:text-white text-sm outline-none resize-none" />
                  </div>
                </div>
              </div>

              {/* Row 4 */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {/* Written Content */}
                <div className="bg-white dark:bg-gray-900 p-6 rounded-2xl shadow-sm border border-gray-200 dark:border-gray-800 space-y-4">
                  <h3 className="font-extrabold text-gray-900 dark:text-white mb-2">9. Written Content Requirements</h3>
                  
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-gray-700 dark:text-gray-300">Tone of Voice</label>
                    <select {...register("tone_of_voice")} className="w-full bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-gray-900 dark:text-white text-sm outline-none">
                      <option value="">Select tone of voice</option>
                      <option value="Professional">Professional</option>
                      <option value="Casual">Casual & Friendly</option>
                      <option value="Luxury">Luxury & Premium</option>
                      <option value="Scientific">Scientific & Clinical</option>
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-gray-700 dark:text-gray-300">SEO Keywords (if applicable)</label>
                    <input {...register("seo_keywords")} placeholder="Enter keywords separated by comma" className="w-full bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-gray-900 dark:text-white text-sm outline-none" />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-gray-700 dark:text-gray-300">Meta Description / Search Focus</label>
                    <textarea {...register("meta_description")} rows={2} placeholder="Enter meta description focus" className="w-full bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-gray-900 dark:text-white text-sm outline-none resize-none" />
                  </div>
                </div>

                {/* Deliverables Needed */}
                <div className="bg-white dark:bg-gray-900 p-6 rounded-2xl shadow-sm border border-gray-200 dark:border-gray-800 space-y-4">
                  <h3 className="font-extrabold text-gray-900 dark:text-white mb-2">10. Deliverables Needed</h3>
                  
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-gray-700 dark:text-gray-300">List all deliverables you need from the team</label>
                    <textarea {...register("deliverables_needed")} rows={7} placeholder="e.g. 5 PDP images, 7 A+ modules, Packaging artwork, Meta title + description" className="w-full bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-gray-900 dark:text-white text-sm outline-none resize-none" />
                  </div>
                </div>
              </div>

              {/* Row 5 */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {/* Timelines */}
                <div className="bg-white dark:bg-gray-900 p-6 rounded-2xl shadow-sm border border-gray-200 dark:border-gray-800 space-y-4">
                  <h3 className="font-extrabold text-gray-900 dark:text-white mb-2">11. Timelines</h3>
                  
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-gray-700 dark:text-gray-300">Deadline <span className="text-red-500">*</span></label>
                      <input type="date" {...register("deadline")} className="w-full bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-gray-900 dark:text-white text-sm outline-none" />
                      {errors.deadline && <p className="text-red-500 text-[10px]">{errors.deadline.message}</p>}
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-gray-700 dark:text-gray-300">Priority Level <span className="text-red-500">*</span></label>
                      <div className="flex gap-2">
                        <label className={`flex-1 text-center py-2 rounded-lg border text-xs font-bold cursor-pointer transition-colors ${formValues.priority_level === 'High' ? 'bg-rose-50 border-rose-200 text-rose-600 dark:bg-rose-900/30 dark:border-rose-800 dark:text-rose-400' : 'bg-gray-50 border-gray-200 text-gray-500 dark:bg-gray-800 dark:border-gray-700'}`}>
                          <input type="radio" value="High" {...register("priority_level")} className="hidden" /> High
                        </label>
                        <label className={`flex-1 text-center py-2 rounded-lg border text-xs font-bold cursor-pointer transition-colors ${formValues.priority_level === 'Medium' ? 'bg-amber-50 border-amber-200 text-amber-600 dark:bg-amber-900/30 dark:border-amber-800 dark:text-amber-400' : 'bg-gray-50 border-gray-200 text-gray-500 dark:bg-gray-800 dark:border-gray-700'}`}>
                          <input type="radio" value="Medium" {...register("priority_level")} className="hidden" /> Medium
                        </label>
                        <label className={`flex-1 text-center py-2 rounded-lg border text-xs font-bold cursor-pointer transition-colors ${formValues.priority_level === 'Low' ? 'bg-emerald-50 border-emerald-200 text-emerald-600 dark:bg-emerald-900/30 dark:border-emerald-800 dark:text-emerald-400' : 'bg-gray-50 border-gray-200 text-gray-500 dark:bg-gray-800 dark:border-gray-700'}`}>
                          <input type="radio" value="Low" {...register("priority_level")} className="hidden" /> Low
                        </label>
                      </div>
                      {errors.priority_level && <p className="text-red-500 text-[10px]">{errors.priority_level.message}</p>}
                    </div>
                  </div>
                </div>

                {/* Additional Context */}
                <div className="bg-white dark:bg-gray-900 p-6 rounded-2xl shadow-sm border border-gray-200 dark:border-gray-800 space-y-4">
                  <h3 className="font-extrabold text-gray-900 dark:text-white mb-2">12. Additional Context / Dependencies</h3>
                  
                  <div className="space-y-1.5">
                    <textarea {...register("additional_context")} rows={4} placeholder="Add any additional context or dependencies" className="w-full bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-gray-900 dark:text-white text-sm outline-none resize-none" />
                  </div>
                </div>
              </div>

              {Object.keys(errors).length > 0 && (
                <div className="bg-red-50 border border-red-200 text-red-600 px-4 py-3 rounded-xl text-sm flex items-center gap-2">
                  <AlertCircle size={16} /> Please fill out all required fields correctly before submitting.
                </div>
              )}
            </form>
          </div>

          {/* Sticky Right Sidebar */}
          <div className="lg:col-span-1">
            <div className="sticky top-6 space-y-6">
              
              {/* Brief Summary */}
              <div className="bg-white dark:bg-gray-900 p-6 rounded-2xl shadow-sm border border-gray-200 dark:border-gray-800 space-y-4">
                <h3 className="font-extrabold text-gray-900 dark:text-white">Brief Summary</h3>
                
                <div className="space-y-4 text-sm">
                  <div>
                    <span className="text-xs text-gray-500 block">Brief Title</span>
                    <p className="font-semibold text-gray-800 dark:text-gray-200">{formValues.product_name || "New Content Brief"}</p>
                  </div>
                  <div className="flex justify-between items-center border-t border-gray-100 dark:border-gray-800 pt-3">
                    <span className="text-xs text-gray-500">Status</span>
                    <span className="px-3 py-1 bg-amber-50 text-amber-600 dark:bg-amber-900/30 dark:text-amber-400 rounded-lg text-xs font-bold uppercase tracking-wide">
                      {existingBrief?.status || "Draft"}
                    </span>
                  </div>
                  <div className="border-t border-gray-100 dark:border-gray-800 pt-3">
                    <span className="text-xs text-gray-500 block mb-1">Created by</span>
                    <p className="font-semibold text-gray-800 dark:text-gray-200">{ticket?.owner_name || user?.email?.split('@')[0]}</p>
                  </div>
                  <div className="border-t border-gray-100 dark:border-gray-800 pt-3">
                    <span className="text-xs text-gray-500 block mb-1">Date Created</span>
                    <p className="font-semibold text-gray-800 dark:text-gray-200">
                      {existingBrief?.created_at ? new Date(existingBrief.created_at).toLocaleDateString("en-GB", { day: 'numeric', month: 'short', year: 'numeric' }) : new Date().toLocaleDateString("en-GB", { day: 'numeric', month: 'short', year: 'numeric' })}
                    </p>
                  </div>
                </div>
              </div>

              {/* Sections Overview */}
              <div className="bg-white dark:bg-gray-900 p-6 rounded-2xl shadow-sm border border-gray-200 dark:border-gray-800 space-y-4">
                <h3 className="font-extrabold text-gray-900 dark:text-white border-b border-gray-100 dark:border-gray-800 pb-3">Sections Overview</h3>
                
                <div className="space-y-4">
                  {sectionsList.map((sec, index) => {
                    const isCompleted = sectionsProgress[sec.id as keyof typeof sectionsProgress];
                    return (
                      <div key={sec.id} className="flex items-center justify-between group">
                        <div className="flex items-center gap-3">
                          <div className={`w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-bold border ${isCompleted ? 'bg-emerald-50 border-emerald-200 text-emerald-600 dark:bg-emerald-900/30 dark:border-emerald-800' : 'bg-gray-50 border-gray-200 text-gray-400 dark:bg-gray-800 dark:border-gray-700'}`}>
                            {index + 1}
                          </div>
                          <div>
                            <p className={`text-xs font-semibold ${isCompleted ? 'text-gray-800 dark:text-gray-200' : 'text-gray-500 dark:text-gray-400'}`}>{sec.label.substring(sec.label.indexOf(" ") + 1)}</p>
                            <p className="text-[9px] text-gray-400 uppercase tracking-wider mt-0.5">
                              {isCompleted ? "Completed" : "Not started"}
                            </p>
                          </div>
                        </div>
                        {isCompleted && <CheckCircle size={14} className="text-emerald-500" />}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Tips */}
              <div className="bg-amber-50 border border-amber-100 dark:bg-amber-950/20 dark:border-amber-900/50 p-5 rounded-2xl">
                <div className="flex items-center gap-2 text-amber-600 dark:text-amber-500 mb-2">
                  <AlertCircle size={16} />
                  <span className="font-bold text-sm">Tips</span>
                </div>
                <p className="text-xs text-amber-700 dark:text-amber-600 leading-relaxed">
                  Be clear and specific in your brief to get the best output from the design & content team.
                </p>
              </div>

            </div>
          </div>
        </div>
      </div>

      {/* Image Preview Modal */}
      {activePreviewImage && (
        <Dialog open={!!activePreviewImage} onOpenChange={(open) => !open && setActivePreviewImage(null)}>
          <DialogContent className="max-w-3xl p-2 bg-black/95 border-gray-800 text-white overflow-hidden">
            <div className="relative flex flex-col items-center">
              <div className="w-full flex items-center justify-between p-3 border-b border-gray-800 text-xs">
                <span className="font-bold truncate max-w-[80%]">{activePreviewImage.name || "Reference Image"}</span>
                <a
                  href={activePreviewImage.url}
                  target="_blank"
                  rel="noreferrer"
                  className="text-blue-400 hover:text-blue-300 underline font-semibold flex items-center gap-1"
                >
                  <Eye size={13} /> Open full size
                </a>
              </div>
              <div className="p-4 max-h-[80vh] flex items-center justify-center overflow-auto">
                <img
                  src={activePreviewImage.url}
                  alt={activePreviewImage.name || "Preview"}
                  className="max-h-[72vh] max-w-full object-contain rounded-lg shadow-2xl"
                />
              </div>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
