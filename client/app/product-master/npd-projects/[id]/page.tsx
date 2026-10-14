"use client";

import { useEffect, useState, useRef, useCallback } from "react";
import { useParams, useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  ArrowLeft,
  Calendar,
  Clock,
  User as UserIcon,
  Plus,
  RefreshCcw,
  Edit2,
  Save,
  Layers,
  ExternalLink,
  PackageCheck,
  CheckCircle2,
  AlertCircle,
  Clock3,
  XCircle,
  PauseCircle,
  Tag,
  DollarSign,
  Info,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { withAuth } from "@/components/auth/withAuth";
import { formatDateGlobal } from "@/components/ui/GlobalDateFormat";
import {
  NpdProjectServices,
  NpdProject,
} from "@/middleware/services/product-master/NpdProjectServices";
import {
  ProductCategoriesService,
  ProductSubCategoriesService,
  ProductSizesService,
  HsnCodesService,
  ProductClassificationsService,
  ProductTagsService,
  UsersService,
  ProcurementTypesService,
  ProductsService,
  ProductsImageService,
} from "@/middleware";
import {
  ProductBomingService,
  ProductBombingSku,
} from "@/middleware/services/product-master/ProductBomingService";
import { ProductFormDialog } from "@/components/product-create-dialog";

const STATUS_OPTIONS = [
  { value: "Pending", label: "Pending", color: "yellow" },
  { value: "In Progress", label: "In Progress", color: "blue" },
  { value: "Completed", label: "Completed", color: "emerald" },
  { value: "On Hold", label: "On Hold", color: "amber" },
  { value: "Cancelled", label: "Cancelled", color: "rose" },
];

function getStatusBadgeClass(status: string) {
  switch (status?.toLowerCase()) {
    case "completed":
      return "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-400 dark:border-emerald-800";
    case "in progress":
    case "in-progress":
      return "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-400 dark:border-blue-800";
    case "on hold":
    case "on-hold":
      return "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-400 dark:border-amber-800";
    case "cancelled":
    case "rejected":
      return "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-400 dark:border-rose-800";
    case "pending":
    default:
      return "bg-yellow-50 text-yellow-700 border-yellow-200 dark:bg-yellow-950/40 dark:text-yellow-400 dark:border-yellow-800";
  }
}

function NPDProjectDetailPage() {
  const params = useParams();
  const router = useRouter();
  const queryClient = useQueryClient();
  const projectId = Number(params.id);

  // Edit Project Dialog state
  const [isEditProjectOpen, setIsEditProjectOpen] = useState(false);
  const [editForm, setEditForm] = useState({
    project_name: "",
    owner_id: 0,
    start_date: "",
    deadline: "",
    revised_deadline: "",
    remarks: "",
    status: "Pending",
  });
  const [isSavingProject, setIsSavingProject] = useState(false);

  // Inline Revised Deadline Editor
  const [isEditingRevisedDeadline, setIsEditingRevisedDeadline] = useState(false);
  const [revisedDeadlineInput, setRevisedDeadlineInput] = useState("");
  const [isUpdatingDeadline, setIsUpdatingDeadline] = useState(false);

  // Users for owner dropdown
  const [usersList, setUsersList] = useState<any[]>([]);

  // Add Sample (ProductFormDialog) states
  const [isAddSampleOpen, setIsAddSampleOpen] = useState(false);
  const [isSubmittingSample, setIsSubmittingSample] = useState(false);
  const [imagePreviews, setImagePreviews] = useState<string[]>([]);
  const selectedImages = useRef<File[]>([]);

  // Dropdown states for ProductFormDialog
  const [categories, setCategories] = useState<any[]>([]);
  const [rawMaterialCategories, setRawMaterialCategories] = useState<any[]>([]);
  const [subCategories, setSubCategories] = useState<any[]>([]);
  const [sizes, setSizes] = useState<any[]>([]);
  const [hsnCodes, setHsnCodes] = useState<any[]>([]);
  const [classification, setClassification] = useState<any[]>([]);
  const [allVendors, setAllVendors] = useState<any[]>([]);
  const [procurementTypes, setProcurementTypes] = useState<any[]>([]);
  const [bomingSkus, setBombingSkus] = useState<any[]>([]);
  const [isLoadingSkus, setIsLoadingSkus] = useState(false);
  const [bombingMessage, setBombingMessage] = useState<any>(null);
  const [bombingFormState, setBombingFormState] = useState<any>({
    selectedSkus: [],
    quantity: "",
    unitOfMeasure: "",
    bombingData: [],
  });

  const formFieldConfigs = [
    { name: "sku", label: "SKU (Auto or Manual)", type: "text", initialValue: "" },
    { name: "name", label: "Sample Name", type: "text", initialValue: "" },
    { name: "description", label: "Description", type: "text", initialValue: "" },
    { name: "barcode", label: "Barcode", type: "text", initialValue: null },
    { name: "color", label: "Color", type: "text", initialValue: "" },
    { name: "cop", label: "COP (Cost Price)", type: "number", initialValue: 0 },
    { name: "mrp", label: "MRP", type: "number", initialValue: 0 },
    { name: "landing_price", label: "Landing Price", type: "number", initialValue: 0 },
    { name: "unit_of_measure", label: "Unit of Measure", type: "select", initialValue: "PCS", options: ["Grms", "kg", "Mtr", "Nos", "PCS", "Set"] },
    { name: "category", label: "Category", type: "number", initialValue: null },
    { name: "sub_category", label: "Sub Category", type: "number", initialValue: null },
    { name: "size", label: "Size", type: "number", initialValue: null },
    { name: "hsn", label: "HSN Code", type: "number", initialValue: null },
    { name: "classification", label: "Classification", type: "number", initialValue: null },
    { name: "tagIds", label: "Collections", type: "array", initialValue: [] },
    { name: "preferred_vendor_ids", label: "Preferred Vendors", type: "array", initialValue: [] },
    { name: "procurement_type_ids", label: "Procurement Types", type: "array", initialValue: [] },
    { name: "remark", label: "Remark", type: "text", initialValue: "" },
  ];

  const initialSampleFormState = formFieldConfigs.reduce((acc, f) => {
    (acc as any)[f.name] = f.initialValue;
    return acc;
  }, {} as any);

  const [sampleFormState, setSampleFormState] = useState<any>({
    ...initialSampleFormState,
    type: "finished_goods",
    main_product_type_id: 7, // Sample type locked
    npd_project_id: projectId,
  });

  // Fetch Project Details
  const {
    data: project,
    isLoading,
    refetch,
    isError,
  } = useQuery<NpdProject>({
    queryKey: ["npd-project-detail", projectId],
    queryFn: () => NpdProjectServices.getNpdProjectDetails(projectId),
    enabled: !!projectId,
  });

  // Load dropdowns for ProductFormDialog
  useEffect(() => {
    const loadDropdowns = async () => {
      try {
        const [
          cats,
          rmCats,
          subCats,
          szs,
          hsn,
          cls,
          vendors,
          procs,
          users,
        ] = await Promise.all([
          ProductCategoriesService.getProductCategories(),
          ProductCategoriesService.getRawMaterialCategories(),
          ProductSubCategoriesService.getSubCategories(),
          ProductSizesService.getSizes(),
          HsnCodesService.getCodes(),
          ProductClassificationsService.getClassifications(),
          UsersService.getAllVendors(),
          ProcurementTypesService.getProcurementTypes(),
          UsersService.getUsers(),
        ]);

        setCategories(cats || []);
        setRawMaterialCategories(rmCats || []);
        setSubCategories(subCats || []);
        setSizes(szs || []);
        setHsnCodes(hsn || []);
        setClassification(cls || []);
        setAllVendors(vendors || []);
        setProcurementTypes(procs || []);
        setUsersList(users || []);
      } catch (err) {
        console.error("Failed to load dialog dropdowns:", err);
      }
    };
    loadDropdowns();
  }, []);

  // When Add Sample dialog opens, prepare state
  useEffect(() => {
    if (isAddSampleOpen) {
      setSampleFormState({
        ...initialSampleFormState,
        type: "finished_goods",
        main_product_type_id: 7,
        npd_project_id: projectId,
        landing_price: 0,
        value: "LOW",
        utilization: "LOW",
        min_stock: 5,
        max_stock: 10,
        available_stock: 0,
        status: "active",
      });
      setImagePreviews([]);
      selectedImages.current = [];
      setBombingFormState({
        selectedSkus: [],
        quantity: "",
        unitOfMeasure: "",
        bombingData: [],
      });
      setBombingMessage(null);

      setIsLoadingSkus(true);
      ProductBomingService.getBomingskus()
        .then((res) => setBombingSkus(res || []))
        .catch((e) => console.error(e))
        .finally(() => setIsLoadingSkus(false));
    }
  }, [isAddSampleOpen, projectId]);

  // Handle sample form change
  const handleSampleFormChange = (field: string, value: any) => {
    if (field === "is_bundle") {
      setSampleFormState((p: any) => ({ ...p, [field]: Boolean(value) }));
      return;
    }
    if (field === "cop") {
      const v = value === "" ? null : Number(value);
      setSampleFormState((p: any) => ({ ...p, cop: v, landing_price: v }));
      return;
    }
    setSampleFormState((p: any) => ({ ...p, [field]: value }));
  };

  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      const filesArray = Array.from(e.target.files);
      selectedImages.current = filesArray;
      const previews = filesArray.map((file) => URL.createObjectURL(file));
      setImagePreviews(previews);
    }
  };

  // Save Sample Product
  const handleSaveSample = async () => {
    if (!sampleFormState.category) {
      return toast.error("Please select a category");
    }
    if (!sampleFormState.cop && sampleFormState.cop !== 0) {
      return toast.error("COP is required");
    }

    setIsSubmittingSample(true);
    try {
      const payload = {
        ...sampleFormState,
        main_product_type_id: 7, // Locked to Sample
        npd_project_id: projectId,
      };

      const newProduct = await ProductsService.postProductCreate(payload);
      const newProductId = newProduct.id;

      // Save BOM if present
      if (newProductId && bombingFormState.bombingData?.length > 0) {
        await Promise.all(
          bombingFormState.bombingData.map((bomItem: any) =>
            ProductBomingService.postProductionBoming({
              product_id: newProductId as number,
              sku: bomItem.sku,
              unit_of_measure: bomItem.unit_of_measure,
              quantity: Number(bomItem.quantity),
              level: Number(bomItem.level) || 1,
              image_url: bomItem.image_url,
            }),
          ),
        );
      }

      // Upload images if present
      if (newProductId && selectedImages.current.length > 0) {
        const imgRes = await ProductsImageService.postProductImageImages(
          newProductId,
          selectedImages.current,
        );
        await ProductsService.patchProductEdit({
          id: newProductId,
          image_url: imgRes.image_urls.join(","),
        });
      }

      toast.success(`Sample SKU ${newProduct.sku || ""} created successfully!`);
      setIsAddSampleOpen(false);
      refetch();
      queryClient.invalidateQueries({ queryKey: ["npd-projects"] });
    } catch (err: any) {
      toast.error(err?.body?.message || err?.message || "Failed to create sample SKU");
    } finally {
      setIsSubmittingSample(false);
    }
  };

  // Quick Status Update
  const handleStatusChange = async (newStatus: string) => {
    try {
      await NpdProjectServices.updateNpdProject(projectId, { status: newStatus });
      toast.success(`Status updated to ${newStatus}`);
      refetch();
      queryClient.invalidateQueries({ queryKey: ["npd-projects"] });
    } catch (err: any) {
      toast.error(err?.body?.message || "Failed to update status");
    }
  };

  // Save Revised Deadline inline
  const handleSaveRevisedDeadline = async () => {
    setIsUpdatingDeadline(true);
    try {
      await NpdProjectServices.updateNpdProject(projectId, {
        revised_deadline: revisedDeadlineInput || undefined,
      });
      toast.success("Revised deadline updated!");
      setIsEditingRevisedDeadline(false);
      refetch();
      queryClient.invalidateQueries({ queryKey: ["npd-projects"] });
    } catch (err: any) {
      toast.error(err?.body?.message || "Failed to update revised deadline");
    } finally {
      setIsUpdatingDeadline(false);
    }
  };

  // Open Full Edit Project Dialog
  const openEditProject = () => {
    if (!project) return;
    setEditForm({
      project_name: project.project_name,
      owner_id: project.owner_id,
      start_date: project.start_date || "",
      deadline: project.deadline || "",
      revised_deadline: project.revised_deadline || "",
      remarks: project.remarks || "",
      status: project.status || "Pending",
    });
    setIsEditProjectOpen(true);
  };

  // Save Full Project Edit
  const handleSaveProjectEdit = async () => {
    if (!editForm.project_name.trim()) {
      return toast.error("Project name is required");
    }
    if (!editForm.owner_id) {
      return toast.error("Owner is required");
    }

    setIsSavingProject(true);
    try {
      await NpdProjectServices.updateNpdProject(projectId, {
        project_name: editForm.project_name.trim(),
        owner_id: Number(editForm.owner_id),
        start_date: editForm.start_date || undefined,
        deadline: editForm.deadline || undefined,
        revised_deadline: editForm.revised_deadline || undefined,
        remarks: editForm.remarks.trim() || undefined,
        status: editForm.status,
      });
      toast.success("Project updated successfully!");
      setIsEditProjectOpen(false);
      refetch();
      queryClient.invalidateQueries({ queryKey: ["npd-projects"] });
    } catch (err: any) {
      toast.error(err?.body?.message || "Failed to update project");
    } finally {
      setIsSavingProject(false);
    }
  };

  if (isLoading) {
    return (
      <div className="container py-8 space-y-6">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-44 w-full rounded-2xl" />
        <Skeleton className="h-64 w-full rounded-2xl" />
      </div>
    );
  }

  if (isError || !project) {
    return (
      <div className="container py-16 text-center space-y-4">
        <AlertCircle className="h-12 w-12 text-destructive mx-auto" />
        <h2 className="text-xl font-bold">NPD Project Not Found</h2>
        <p className="text-muted-foreground text-sm">
          The requested project #{projectId} could not be loaded.
        </p>
        <Button onClick={() => router.push("/product-master/npd-projects")}>
          <ArrowLeft className="h-4 w-4 mr-2" /> Back to NPD Projects
        </Button>
      </div>
    );
  }

  const sampleProducts = project.products || [];

  return (
    <div className="flex min-h-screen flex-col">
      <main className="container flex-1 py-8 space-y-6">
        {/* Top Navigation & Action Buttons */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Button
              variant="outline"
              size="icon"
              onClick={() => router.push("/product-master/npd-projects")}
              title="Back to NPD Projects"
            >
              <ArrowLeft className="h-4 w-4" />
            </Button>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs font-bold text-muted-foreground">
                  #{project.id}
                </span>
                <h1 className="text-2xl font-bold tracking-tight">
                  {project.project_name}
                </h1>
              </div>
              <p className="text-xs text-muted-foreground mt-0.5">
                Created on {formatDateGlobal(project.created_at)}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            <Button
              variant="outline"
              size="sm"
              onClick={() => refetch()}
              title="Refresh"
            >
              <RefreshCcw className="h-3.5 w-3.5 mr-1.5" /> Refresh
            </Button>

            <Button
              variant="outline"
              size="sm"
              onClick={openEditProject}
            >
              <Edit2 className="h-3.5 w-3.5 mr-1.5" /> Edit Project
            </Button>

            <Button
              onClick={() => setIsAddSampleOpen(true)}
              className="bg-primary text-primary-foreground font-semibold shadow-sm"
              size="sm"
            >
              <Plus className="h-4 w-4 mr-1.5" /> Add Sample
            </Button>
          </div>
        </div>

        {/* Project Overview Card (Details on Top) */}
        <div className="rounded-2xl border bg-card p-6 shadow-sm space-y-6">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-purple-50 dark:bg-purple-950/50 flex items-center justify-center text-purple-600 dark:text-purple-400 border border-purple-200 dark:border-purple-800">
                <Layers className="h-5 w-5" />
              </div>
              <div>
                <span className="text-[11px] uppercase tracking-wider font-semibold text-muted-foreground">
                  NPD Project Overview
                </span>
                <h2 className="text-lg font-bold text-foreground">
                  {project.project_name}
                </h2>
              </div>
            </div>

            {/* Quick Status Selector */}
            <div className="flex items-center gap-3">
              <span className="text-xs font-semibold text-muted-foreground">
                Status:
              </span>
              <Select
                value={project.status || "Pending"}
                onValueChange={handleStatusChange}
              >
                <SelectTrigger className="w-[160px] h-9 text-xs font-semibold">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {STATUS_OPTIONS.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>
                      <span
                        className={`inline-block w-2 h-2 rounded-full mr-2 bg-${opt.color}-500`}
                      />
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Grid of Key Info */}
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-6">
            {/* Owner */}
            <div className="space-y-1">
              <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                Project Owner
              </span>
              <div className="flex items-center gap-2 mt-1">
                <div className="w-7 h-7 rounded-full bg-blue-50 dark:bg-blue-950/50 flex items-center justify-center text-blue-600 dark:text-blue-400 border border-blue-100 dark:border-blue-900">
                  <UserIcon size={14} />
                </div>
                <div>
                  <p className="text-sm font-bold text-foreground leading-tight">
                    {project.owner_name || `User #${project.owner_id}`}
                  </p>
                  {project.owner_email && (
                    <p className="text-[11px] text-muted-foreground">
                      {project.owner_email}
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* Start Date */}
            <div className="space-y-1">
              <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                Start Date
              </span>
              <p className="text-sm font-semibold flex items-center gap-1.5 mt-1 text-foreground">
                <Calendar size={14} className="text-muted-foreground" />
                {project.start_date ? formatDateGlobal(project.start_date) : "-"}
              </p>
            </div>

            {/* Initial Deadline */}
            <div className="space-y-1">
              <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                Initial Deadline
              </span>
              <p className="text-sm font-semibold flex items-center gap-1.5 mt-1 text-foreground">
                <Calendar size={14} className="text-muted-foreground" />
                {project.deadline ? formatDateGlobal(project.deadline) : "-"}
              </p>
            </div>

            {/* Revised Deadline (with + ADD REVISED UI) */}
            <div className="space-y-1">
              <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                Revised Deadline
              </span>
              {isEditingRevisedDeadline ? (
                <div className="flex items-center gap-1.5 mt-1">
                  <Input
                    type="date"
                    value={revisedDeadlineInput}
                    onChange={(e) => setRevisedDeadlineInput(e.target.value)}
                    className="h-8 text-xs w-[140px]"
                  />
                  <Button
                    size="sm"
                    className="h-8 px-2"
                    disabled={isUpdatingDeadline}
                    onClick={handleSaveRevisedDeadline}
                  >
                    <Save className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-8 px-2"
                    onClick={() => setIsEditingRevisedDeadline(false)}
                  >
                    ✕
                  </Button>
                </div>
              ) : project.revised_deadline ? (
                <div className="flex items-center gap-2 mt-1">
                  <p className="text-sm font-bold text-purple-600 dark:text-purple-400 flex items-center gap-1.5">
                    <Calendar size={14} />
                    {formatDateGlobal(project.revised_deadline)}
                  </p>
                  <button
                    onClick={() => {
                      setRevisedDeadlineInput(project.revised_deadline || "");
                      setIsEditingRevisedDeadline(true);
                    }}
                    className="text-[11px] text-purple-600 hover:underline font-semibold"
                  >
                    Edit
                  </button>
                </div>
              ) : (
                <div className="mt-1">
                  <button
                    onClick={() => {
                      setRevisedDeadlineInput("");
                      setIsEditingRevisedDeadline(true);
                    }}
                    className="inline-flex items-center gap-1 text-xs font-bold text-purple-600 dark:text-purple-400 hover:text-purple-700 bg-purple-50 dark:bg-purple-950/50 hover:bg-purple-100 px-2.5 py-1 rounded-md transition-colors"
                  >
                    <Plus size={12} /> ADD REVISED
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Remarks Section */}
          {project.remarks && (
            <div className="pt-3 border-t">
              <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                Remarks & Notes
              </span>
              <p className="text-sm text-foreground/90 mt-1 whitespace-pre-wrap">
                {project.remarks}
              </p>
            </div>
          )}
        </div>

        {/* Linked Samples Section */}
        <div className="rounded-2xl border bg-card shadow-sm overflow-hidden space-y-0">
          <div className="p-4 border-b bg-muted/40 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <h3 className="text-base font-bold text-foreground">
                Sample SKUs ({sampleProducts.length})
              </h3>
              <span className="text-xs text-muted-foreground">
                • Products linked to this NPD Project (Sample type)
              </span>
            </div>
            <Button
              size="sm"
              onClick={() => setIsAddSampleOpen(true)}
              className="flex items-center gap-1.5"
            >
              <Plus className="h-3.5 w-3.5" /> Add Sample
            </Button>
          </div>

          {sampleProducts.length === 0 ? (
            <div className="p-12 text-center text-muted-foreground flex flex-col items-center justify-center">
              <PackageCheck className="h-12 w-12 text-muted-foreground/40 mb-3" />
              <h4 className="text-base font-semibold text-foreground mb-1">
                No Samples Added Yet
              </h4>
              <p className="text-sm mb-4 max-w-sm">
                Click &quot;Add Sample&quot; to create the first sample SKU for this NPD project.
              </p>
              <Button
                onClick={() => setIsAddSampleOpen(true)}
                variant="outline"
                size="sm"
              >
                <Plus className="h-4 w-4 mr-1.5" /> Add First Sample
              </Button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-[60px]">Image</TableHead>
                    <TableHead>SKU</TableHead>
                    <TableHead>Product Name</TableHead>
                    <TableHead>Cost (COP)</TableHead>
                    <TableHead>MRP</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Created At</TableHead>
                    <TableHead className="w-[80px] text-center">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {sampleProducts.map((prod: any) => (
                    <TableRow key={prod.id}>
                      <TableCell>
                        {prod.image_url ? (
                          <img
                            src={prod.image_url.split(",")[0]}
                            alt={prod.sku}
                            className="w-10 h-10 rounded-lg object-cover border"
                          />
                        ) : (
                          <div className="w-10 h-10 rounded-lg bg-muted flex items-center justify-center text-[10px] text-muted-foreground">
                            No Img
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="font-mono font-bold text-xs text-foreground">
                        {prod.sku}
                      </TableCell>
                      <TableCell className="font-semibold text-sm">
                        {prod.name || "-"}
                      </TableCell>
                      <TableCell className="text-sm font-mono">
                        ₹{prod.cop ?? 0}
                      </TableCell>
                      <TableCell className="text-sm font-mono font-semibold">
                        ₹{prod.mrp ?? 0}
                      </TableCell>
                      <TableCell>
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-400 dark:border-emerald-800">
                          {prod.status || "Active"}
                        </span>
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {prod.created_at ? formatDateGlobal(prod.created_at) : "-"}
                      </TableCell>
                      <TableCell className="text-center">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-blue-600 hover:text-blue-700 hover:bg-blue-50"
                          onClick={() => router.push(`/product-master/products/${prod.id}`)}
                          title="View Product"
                        >
                          <ExternalLink className="h-4 w-4" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </div>

        {/* Edit Project Dialog */}
        <Dialog open={isEditProjectOpen} onOpenChange={setIsEditProjectOpen}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>Edit NPD Project</DialogTitle>
            </DialogHeader>
            <div className="space-y-4 py-2">
              <div className="space-y-1.5">
                <Label className="required">Project Name</Label>
                <Input
                  value={editForm.project_name}
                  onChange={(e) =>
                    setEditForm((p) => ({ ...p, project_name: e.target.value }))
                  }
                  placeholder="Enter project name"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="required">Owner</Label>
                <Select
                  value={editForm.owner_id ? String(editForm.owner_id) : ""}
                  onValueChange={(val) =>
                    setEditForm((p) => ({ ...p, owner_id: Number(val) }))
                  }
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select project owner" />
                  </SelectTrigger>
                  <SelectContent>
                    {usersList.map((u: any) => (
                      <SelectItem key={u.id} value={String(u.id)}>
                        {u.name || u.email}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Start Date</Label>
                  <Input
                    type="date"
                    value={editForm.start_date}
                    onChange={(e) =>
                      setEditForm((p) => ({ ...p, start_date: e.target.value }))
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Deadline</Label>
                  <Input
                    type="date"
                    value={editForm.deadline}
                    onChange={(e) =>
                      setEditForm((p) => ({ ...p, deadline: e.target.value }))
                    }
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Revised Deadline</Label>
                  <Input
                    type="date"
                    value={editForm.revised_deadline}
                    onChange={(e) =>
                      setEditForm((p) => ({
                        ...p,
                        revised_deadline: e.target.value,
                      }))
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Status</Label>
                  <Select
                    value={editForm.status}
                    onValueChange={(val) =>
                      setEditForm((p) => ({ ...p, status: val }))
                    }
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {STATUS_OPTIONS.map((opt) => (
                        <SelectItem key={opt.value} value={opt.value}>
                          {opt.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label>Remarks</Label>
                <Textarea
                  value={editForm.remarks}
                  onChange={(e) =>
                    setEditForm((p) => ({ ...p, remarks: e.target.value }))
                  }
                  placeholder="Optional project notes..."
                  rows={3}
                />
              </div>
            </div>

            <DialogFooter>
              <Button
                variant="outline"
                onClick={() => setIsEditProjectOpen(false)}
              >
                Cancel
              </Button>
              <Button
                disabled={isSavingProject}
                onClick={handleSaveProjectEdit}
              >
                {isSavingProject ? "Saving..." : "Save Changes"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Add Sample Dialog (reuses ProductFormDialog with main_product_type_id=7 locked) */}
        {isAddSampleOpen && (
          <ProductFormDialog
            open={isAddSampleOpen}
            setOpen={setIsAddSampleOpen}
            formState={sampleFormState}
            handleFormChange={handleSampleFormChange}
            handleImageChange={handleImageChange}
            handleSave={handleSaveSample}
            imagePreviews={imagePreviews}
            categories={categories}
            rawMaterialCategories={rawMaterialCategories}
            subCategories={subCategories}
            sizes={sizes}
            hsnCodes={hsnCodes}
            classification={classification}
            fields={formFieldConfigs}
            isSubmitting={isSubmittingSample}
            handleBombingFormChange={(field, val) =>
              setBombingFormState((p: any) => ({ ...p, [field]: val }))
            }
            handleBomingSkuChange={() => {}}
            bombingFormState={bombingFormState}
            bomingSkus={bomingSkus}
            isLoadingSkus={isLoadingSkus}
            bombingMessage={bombingMessage}
            allVendors={allVendors}
            procurementTypes={procurementTypes}
            hideTrigger={true}
            mainType={{ id: 7, name: "Sample" }}
            npdProjects={[{ id: project.id, project_name: project.project_name }]}
          />
        )}
      </main>
    </div>
  );
}

export default withAuth(NPDProjectDetailPage, [1, 2, 3, 4, 5, 7, 8, 10]);
