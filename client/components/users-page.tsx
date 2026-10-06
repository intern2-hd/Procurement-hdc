"use client";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useEffect, useMemo, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import useSearchStore from "@/stores/searchStore";
import useStore from "@/stores/authStore";
import { useProcurementDropdownStore } from "@/stores/dropdownStore";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DeleteConfirmationDialog } from "@/components/ui/confirm-delete";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { UsersService, UserRolesService } from "@/middleware";
import {
  ColumnDef,
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  useReactTable,
} from "@tanstack/react-table";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { toast } from "sonner";
import { Skeleton } from "@/components/ui/skeleton";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Ban,
  CheckCircle2,
  Clock3,
  MoreHorizontal,
  RotateCcw,
  ShieldCheck,
  ShieldOff,
} from "lucide-react";

export default function UsersPage() {
  const searchParams = useSearchParams();

  const tabParam = searchParams.get("tab");
  const [activeTab, setActiveTab] = useState(tabParam || "users");
  const [users, setUsers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [vendors, setVendors] = useState<any[]>([]);
  const [loadingVendors, setLoadingVendors] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<string>("");
  const [roles, setRoles] = useState<any[]>([]);
  const [name, setName] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [editingUser, setEditingUser] = useState<any | null>(null);
  const [emailError, setEmailError] = useState("");
  const [phoneError, setPhoneError] = useState("");
  const [location, setLocation] = useState("Ahmedabad");

  const [paymentMode, setPaymentMode] = useState<string>("NEFT");
  const [beneAccountName, setBeneAccountName] = useState("");
  const [beneAccountNo, setBeneAccountNo] = useState("");
  const [beneIfsc, setBeneIfsc] = useState("");

  const { setDropdowns, globalVendors, globalOwners } =
    useProcurementDropdownStore();

  const router = useRouter();

  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const validationToken = useStore((state) => state.validationToken);
  const searchTerm = useSearchStore((state) => state.searchTerm);
  const userIsSuperAdmin = useStore((state) => state.user?.is_super_admin);
  const currentUserId = useStore((state) => state.user?.id);
  const [userEmailSearchTerm, setUserEmailSearchTerm] = useState("");

  // Access Requests state
  const [accessRequests, setAccessRequests] = useState<any[]>([]);
  const [loadingRequests, setLoadingRequests] = useState(false);
  const [requestStatusFilter, setRequestStatusFilter] = useState<string>("all");
  const [requestSearchTerm, setRequestSearchTerm] = useState<string>("");
  const [selectedRole, setSelectedRole] = useState<string>("");
  const [processingRequestId, setProcessingRequestId] = useState<number | null>(null);

  useEffect(() => {
    if (tabParam && tabParam !== activeTab) {
      setActiveTab(tabParam);
    }
  }, [tabParam]);

  const handleTabChange = (newTab: string) => {
    setActiveTab(newTab);
    const newParams = new URLSearchParams(searchParams.toString());
    newParams.set("tab", newTab);
    router.replace(`/users?${newParams.toString()}`);
  };

  const loadData = async () => {
    setLoading(true);
    const valid = await validationToken();
    if (!valid) {
      router.push("/auth/login");
      return;
    }
    try {
      const res = await UsersService.getAllUser();
      setUsers(res);
      const rolesRes = await UserRolesService.getAllUserRole();
      setRoles(rolesRes);
    } catch (error) {
      console.error("Failed to fetch users or roles", error);
      toast.error("Failed to fetch users or roles");
    } finally {
      setLoading(false);
    }
  };

  const loadVendors = async () => {
    setLoadingVendors(true);
    try {
      const res = await UsersService.getAllVendors();
      setVendors(res);
    } catch (error: any) {
      if (error.status === 204) {
        setVendors([]);
      } else {
        toast.error("Failed to fetch vendors");
      }
    } finally {
      setLoadingVendors(false);
    }
  };

  // Loads requests using the selected status and search filters.
  const loadAccessRequests = async () => {
    if (!userIsSuperAdmin) return;
    setLoadingRequests(true);
    try {
      const status = requestStatusFilter === "all" ? undefined : requestStatusFilter;
      const res = await UsersService.getAccessRequestsList(status, requestSearchTerm);
      setAccessRequests(res);
    } catch (error: any) {
      console.error("Failed to fetch access requests", error);
      toast.error("Failed to fetch access requests");
    } finally {
      setLoadingRequests(false);
    }
  };

  useEffect(() => {
    if (activeTab === "access-requests" && userIsSuperAdmin) {
      loadAccessRequests();
    }
  }, [activeTab, userIsSuperAdmin, requestStatusFilter, requestSearchTerm]);
  useEffect(() => {
    loadData();
    loadVendors();
  }, []);

  const filteredVendors = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    if (!term) return vendors;
    return vendors.filter(
      (vendor) =>
        vendor.name?.toLowerCase().includes(term) ||
        vendor.phone_number?.toLowerCase().includes(term) ||
        vendor.email?.toLowerCase().includes(term),
    );
  }, [vendors, searchTerm]);
  const filteredUsers = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    const emailTerm = userEmailSearchTerm.trim().toLowerCase();
    return users.filter(
      (user) =>
        (!term ||
          user.name?.toLowerCase().includes(term) ||
          user.phoneNumber?.toLowerCase().includes(term) ||
          user.email?.toLowerCase().includes(term) ||
          String(user.role).includes(term)) &&
        (!emailTerm || user.email?.toLowerCase().includes(emailTerm)),
    );
  }, [users, searchTerm, userEmailSearchTerm]);

  const handleDeleteUser = async () => {
    if (!editingUser) return;
    try {
      await UsersService.deleteUserDelete(editingUser.id);

      toast.success(
        activeTab === "vendors"
          ? "Vendor deleted successfully"
          : "User deleted successfully",
      );

      if (activeTab === "vendors") {
        // Remove from global state
        const updatedVendors = globalVendors.filter(
          (vendor) => vendor.id !== editingUser.id,
        );
        setDropdowns({ globalVendors: updatedVendors });
        // Refresh local state
        await loadVendors();
      } else {
        // Remove from global state
        const updatedOwners = globalOwners.filter(
          (owner) => owner.id !== editingUser.id,
        );
        setDropdowns({ globalOwners: updatedOwners });
        // Refresh local state
        await loadData();
      }

      setDeleteDialogOpen(false);
      setEditingUser(null);
    } catch (error) {
      console.error("Delete failed", error);
      toast.error(
        activeTab === "vendors"
          ? "Failed to delete vendor"
          : "Failed to delete user",
      );
    }
  };

  const vendorColumns: ColumnDef<any>[] = [
    {
      accessorKey: "name",
      header: "Name",
      size: 220,
      cell: ({ row }) => <span>{row.getValue("name")}</span>,
    },
    {
      accessorKey: "phone_number",
      header: "Phone",
      size: 160,
      cell: ({ row }) => <span>{row.getValue("phone_number")}</span>,
    },
    {
      accessorKey: "email",
      header: "Email",
      size: 340,
      cell: ({ row }) => <span>{row.getValue("email")}</span>,
    },
    {
      accessorKey: "created_at",
      header: "Created At",
      size: 170,
      cell: ({ row }) => {
        const isoString = row.getValue("created_at") as string;
        const dateOnly = new Date(isoString).toLocaleDateString("en-IN", {
          year: "numeric",
          month: "short",
          day: "numeric",
        });
        return <span>{dateOnly}</span>;
      },
    },
  ];
  const columns: ColumnDef<any>[] = [
    {
      accessorKey: "email",
      header: "Email",
      size: 300,
      minSize: 260,
      cell: ({ row }) => (
        <div className="min-w-0 space-y-0.5">
          {row.original.name && (
            <div className="truncate font-medium text-foreground">
              {row.original.name}
            </div>
          )}
          <div className="truncate text-base text-slate-700 dark:text-slate-300">
            {row.getValue("email") || "No email"}
          </div>
        </div>
      ),
    },
    {
      accessorKey: "status",
      header: "Status",
      size: 110,
      cell: ({ row }) => {
        const status = row.getValue("status") as string;
        const statusStyle =
          status === "active"
            ? "border-emerald-300 bg-emerald-100 text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200"
            : status === "pending"
              ? "border-amber-300 bg-amber-100 text-amber-950 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200"
              : "border-rose-500 bg-rose-200 text-rose-950 ring-1 ring-inset ring-rose-300 dark:border-rose-700 dark:bg-rose-900 dark:text-rose-50 dark:ring-rose-700";
        return (
          <Badge
            variant="outline"
            className={`px-3 py-1 text-sm font-semibold capitalize ${statusStyle}`}
          >
            {status === "blocked" && <Ban className="mr-1 h-3.5 w-3.5" />}
            {status}
          </Badge>
        );
      },
    },
    {
      accessorKey: "role",
      header: "Role",
      size: 140,
      cell: ({ row }) => {
        const roleId: number = row.getValue("role");
        let roleLabel = "";
        if (roleId === 1) {
          roleLabel = "Admin";
        } else if (roleId === 2) {
          roleLabel = "Production";
        } else if (roleId === 3) {
          roleLabel = "Sales";
        } else if (roleId === 4) {
          roleLabel = "Warehouse";
        } else if (roleId === 5) {
          roleLabel = "Marketing";
        } else if (roleId === 7) {
          roleLabel = "Dev";
        } else if (roleId === 8) {
          roleLabel = "Dummy";
        } else if (roleId === 9) {
          roleLabel = "Merchandise";
        } else if (roleId === 10) {
          roleLabel = "Finance";
        }
        return (
          <Badge
            variant="outline"
            className="border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-900 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100"
          >
            {roleLabel}
          </Badge>
        );
      },
    },
    {
      accessorKey: "is_super_admin",
      header: "Super Admin",
      size: 150,
      cell: ({ row }) =>
        row.original.is_super_admin ? (
          <div className="flex justify-center">
            <Badge className="border border-violet-300 bg-violet-100 px-3 py-1 text-sm font-semibold text-violet-950 hover:bg-violet-100 dark:border-violet-800 dark:bg-violet-950/60 dark:text-violet-200 dark:hover:bg-violet-950/60">
              <ShieldCheck className="mr-1 h-3 w-3" />
              Super Admin
            </Badge>
          </div>
        ) : (
          <div className="text-center text-base text-slate-700 dark:text-slate-300">
            --
          </div>
        ),
    },
    {
      accessorKey: "created_at",
      header: "Created At",
      size: 140,
      cell: ({ row }) => {
        const isoString = row.getValue("created_at") as string;
        if (!isoString) return <span className="text-slate-700 dark:text-slate-300">--</span>;
        const dateOnly = new Date(isoString).toLocaleDateString("en-IN", {
          year: "numeric",
          month: "short",
          day: "numeric",
        });
        return <span className="text-base text-slate-700 dark:text-slate-300">{dateOnly}</span>;
      },
    },
    {
      id: "actions",
      header: () => <div className="text-right">Actions</div>,
      size: 72,
      minSize: 72,
      maxSize: 72,
      cell: ({ row }) => {
        const user = row.original;
        if (!userIsSuperAdmin) return null;

        const canManageAccount = user.id !== currentUserId;
        if (!canManageAccount) {
          return (
            <span className="text-sm font-medium text-slate-700 dark:text-slate-300">Current account</span>
          );
        }

        return (
          <div className="flex justify-end" onClick={(event) => event.stopPropagation()}>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
                  aria-label={`Actions for ${user.name || user.email || "user"}`}
                >
                  <MoreHorizontal className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" side="bottom" sideOffset={4} className="w-56">
                <DropdownMenuLabel className="truncate text-sm font-medium text-slate-700 dark:text-slate-300">
                  {user.name || user.email || "User actions"}
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                {user.status === "active" ? (
                  <DropdownMenuItem
                    className="cursor-pointer"
                    onSelect={() => {
                      if (window.confirm("Are you sure you want to block this user?")) {
                        void handleUpdateUserStatus(user.id, "blocked");
                      }
                    }}
                  >
                    <Ban className="mr-2 h-4 w-4 text-destructive" />
                    <span>Block account</span>
                  </DropdownMenuItem>
                ) : (
                  <DropdownMenuItem
                    className="cursor-pointer"
                    onSelect={() => {
                      if (window.confirm("Are you sure you want to reactivate this user?")) {
                        void handleUpdateUserStatus(user.id, "active");
                      }
                    }}
                  >
                    <RotateCcw className="mr-2 h-4 w-4 text-emerald-600" />
                    <span>Reactivate account</span>
                  </DropdownMenuItem>
                )}
                {user.is_super_admin ? (
                  <DropdownMenuItem
                    className="cursor-pointer"
                    onSelect={() => {
                      if (
                        window.confirm(
                          `Revoke Super Admin permission from ${user.email || user.name}?`,
                        )
                      ) {
                        void handleUpdateUserSuperAdmin(user.id, false);
                      }
                    }}
                  >
                    <ShieldOff className="mr-2 h-4 w-4 text-amber-600" />
                    <span>Revoke Super Admin</span>
                  </DropdownMenuItem>
                ) : user.status === "active" ? (
                  <DropdownMenuItem
                    className="cursor-pointer"
                    onSelect={() => {
                      if (
                        window.confirm(
                          `Grant Super Admin permission to ${user.email || user.name}?`,
                        )
                      ) {
                        void handleUpdateUserSuperAdmin(user.id, true);
                      }
                    }}
                  >
                    <ShieldCheck className="mr-2 h-4 w-4 text-primary" />
                    <span>Make Super Admin</span>
                  </DropdownMenuItem>
                ) : null}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        );
      },
    },
  ];

  const vendorTable = useReactTable({
    data: filteredVendors,
    columns: vendorColumns,
    getCoreRowModel: getCoreRowModel(),
  });
  const table = useReactTable({
    data: filteredUsers,
    columns,
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
  });

  const handleOpenDialog = (user?: any) => {
    if (user) {
      setEditingUser(user);
      setEmail(user.email || "");
      setPassword("");
      setRole(String(user.role) || "");
      setName(user.name || "");
      setPhoneNumber(user.phone_number || "");
      setPaymentMode(user.payment_mode || "NEFT");
      setBeneAccountName(user.bene_account_name || "");
      setBeneAccountNo(user.bene_account_no || "");
      setBeneIfsc(user.bene_ifsc || "");
      setLocation(user.location || "Ahmedabad");
    } else {
      setEditingUser(null);
      setEmail("");
      setPassword("");
      setRole("");
      setName("");
      setPhoneNumber("");
      setPaymentMode("NEFT");
      setBeneAccountName("");
      setBeneAccountNo("");
      setBeneIfsc("");
      setLocation("Ahmedabad");
    }
    setDialogOpen(true);
  };
  const handleSaveUser = async () => {
    if (activeTab === "vendors") {
      if (
        !name ||
        !phoneNumber ||
        !beneAccountName ||
        !beneAccountNo ||
        !beneIfsc
      ) {
        toast.error(
          "All vendor details (Name, Phone, and Bank Details) are mandatory.",
        );
        return;
      }
      if (phoneNumber.length !== 10) {
        toast.error("Phone number must be exactly 10 digits.");
        return;
      }
      if (beneIfsc.length !== 11) {
        toast.error("IFSC Code must be exactly 11 characters.");
        return;
      }
    }

    try {
      if (editingUser) {
        const payload = {
          id: editingUser.id,
          email: email || undefined,
          password: password || undefined,
          role: activeTab === "vendors" ? 6 : Number(role),
          location: activeTab === "vendors" ? undefined : location,
          name: name || "",
          phone_number: phoneNumber || "",
          payment_mode: activeTab === "vendors" ? paymentMode : undefined,
          bene_account_name: activeTab === "vendors" ? beneAccountName : undefined,
          bene_account_no: activeTab === "vendors" ? beneAccountNo : undefined,
          bene_ifsc: activeTab === "vendors" ? beneIfsc : undefined,
        };
        await UsersService.patchUserEdit(payload);

        toast.success(
          `${activeTab === "vendors" ? "Vendor" : "User"} updated successfully`,
        );

        // Manually update the Zustand store after editing
        if (activeTab === "vendors") {
          const updatedVendors = globalVendors.map((vendor) =>
            vendor.id === editingUser.id
              ? {
                  ...vendor,
                  name: payload.name,
                  phone_number: payload.phone_number,
                  email: payload.email,
                  payment_mode: payload.payment_mode,
                  bene_account_name: payload.bene_account_name,
                  bene_account_no: payload.bene_account_no,
                  bene_ifsc: payload.bene_ifsc,
                }
              : vendor,
          );
          setDropdowns({ globalVendors: updatedVendors });
        } else {
          const updatedOwners = globalOwners.map((owner) =>
            owner.id === editingUser.id
              ? { ...owner, email: payload.email }
              : owner,
          );
          setDropdowns({ globalOwners: updatedOwners });
        }
      } else if (activeTab === "vendors") {
        const newUser = await UsersService.postUserCreate({
          name: name || "",
          email: email || undefined,
          phone_number: phoneNumber || "",
          password: undefined,
          role: 6,
          payment_mode: paymentMode,
          bene_account_name: beneAccountName,
          bene_account_no: beneAccountNo,
          bene_ifsc: beneIfsc,
        });

        toast.success("Vendor created successfully");
        // Add the new vendor to the Zustand store
        setDropdowns({ globalVendors: [...globalVendors, newUser] });
      } else {
        const newUser = await UsersService.postUserCreate({
          name: name || "",
          email: email || "",
          phone_number: phoneNumber || "",
          password: password,
          role: Number(role),
          location: location,
        });

        toast.success("User created successfully");
        // Add the new user to the Zustand store
        setDropdowns({ globalOwners: [...globalOwners, newUser] });
      }

      // Reset and refresh
      setDialogOpen(false);
      setEmail("");
      setPassword("");
      setRole("");
      setEditingUser(null);
      setName("");
      setPhoneNumber("");
      setLocation("Ahmedabad");
      await (activeTab === "vendors" ? loadVendors() : loadData());
    } catch (error) {
      console.error("Failed to submit", error);
      toast.error(`Failed to save ${activeTab === "vendors" ? "vendor" : "user"}`);
    }
  };

  // Access Requests handlers
  // Approves a request with the selected role, then refreshes the list.
  const handleApproveRequest = async (requestId: number) => {
    if (!selectedRole) {
      toast.error("Please select a role");
      return;
    }
    setProcessingRequestId(requestId);
    try {
      await UsersService.postApproveAccessRequest(requestId, { role_id: Number(selectedRole) });
      toast.success("Access request approved");
      setSelectedRole("");
      await loadAccessRequests();
    } catch (error: any) {
      console.error("Failed to approve request", error);
      toast.error("Failed to approve request");
    } finally {
      setProcessingRequestId(null);
    }
  };

  // Blocks a pending request, then refreshes the list.
  const handleBlockRequest = async (requestId: number) => {
    setProcessingRequestId(requestId);
    try {
      await UsersService.postBlockAccessRequest(requestId);
      toast.success("Access request blocked");
      await loadAccessRequests();
    } catch (error: any) {
      console.error("Failed to block request", error);
      toast.error("Failed to block request");
    } finally {
      setProcessingRequestId(null);
    }
  };

  const handleUpdateUserStatus = async (userId: number, newStatus: string) => {
    try {
      await UsersService.patchUserStatus(userId, { status: newStatus });
      toast.success(`User ${newStatus === "blocked" ? "blocked" : "reactivated"}`);
      await loadData();
    } catch (error: any) {
      console.error("Failed to update user status", error);
      toast.error(error?.body?.message || "Failed to update user status");
    }
  };

  const handleUpdateUserSuperAdmin = async (
    userId: number,
    isSuperAdmin: boolean,
  ) => {
    try {
      await UsersService.patchUserSuperAdmin(userId, {
        is_super_admin: isSuperAdmin,
      });
      toast.success(
        isSuperAdmin
          ? "Super Admin permission granted"
          : "Super Admin permission revoked",
      );
      await loadData();
    } catch (error: any) {
      console.error("Failed to update Super Admin permission", error);
      toast.error(
        error?.body?.message || "Failed to update Super Admin permission",
      );
    }
  };

  return (
    <div className="min-h-screen flex flex-col">
      <main className="container py-8 flex-1">
        <div className="flex justify-between items-center mb-4">
          <h1 className="text-2xl font-bold">Users</h1>
          <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
            <DialogTrigger asChild>
              <Button
                variant="default"
                onClick={() => {
                  setEditingUser(null);
                  setEmail("");
                  setPassword("");
                  setRole("");
                  setName("");
                  setPhoneNumber("");
                  setPaymentMode("NEFT");
                  setBeneAccountName("");
                  setBeneAccountNo("");
                  setBeneIfsc("");
                  setLocation("Ahmedabad");
                  setDialogOpen(true);
                }}
              >
                {activeTab === "vendors" ? "Create Vendor" : "Create User"}
              </Button>
            </DialogTrigger>
            <DialogContent aria-describedby="">
              <DialogHeader>
                <DialogTitle>
                  {editingUser
                    ? `Edit ${activeTab === "vendors" ? "Vendor" : "User"}`
                    : `Create New ${activeTab === "vendors" ? "Vendor" : "User"}`}
                </DialogTitle>
              </DialogHeader>
              <div className="grid gap-4 py-4">
                <div className="grid grid-cols-4 items-center gap-4">
                  <Label htmlFor="email" className="text-right">
                    Email
                  </Label>
                  <div className="col-span-3 space-y-1">
                    <Input
                      id="email"
                      value={email}
                      onChange={(e) => {
                        const val = e.target.value;
                        setEmail(val);
                        if (val === "") {
                          setEmailError("");
                        } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val)) {
                          setEmailError("Invalid email address");
                        } else {
                          setEmailError("");
                        }
                      }}
                      placeholder="vendor@example.com"
                    />
                    {emailError && (
                      <p className="text-sm text-red-500">{emailError}</p>
                    )}
                  </div>
                </div>
                {activeTab === "vendors" && (
                  <>
                    <div className="grid grid-cols-4 items-center gap-4">
                      <Label htmlFor="name" className="text-right">
                        Name
                      </Label>
                      <Input
                        id="name"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        className="col-span-3"
                        placeholder="Vendor Name"
                      />
                    </div>
                    <div className="grid grid-cols-4 items-center gap-4">
                      <Label htmlFor="phone" className="text-right">
                        Phone
                      </Label>
                      <div className="col-span-3 space-y-1">
                        <div className="relative w-full">
                          {/* +91 prefix */}
                          <span className="absolute inset-y-0 left-0 flex items-center pl-3 text-sm text-muted-foreground pointer-events-none">
                            +91
                          </span>

                          {/* Phone input */}
                          <Input
                            id="phone"
                            type="tel"
                            inputMode="numeric"
                            pattern="[0-9]*"
                            maxLength={10}
                            value={phoneNumber}
                            onChange={(e) => {
                              const val = e.target.value;
                              if (/^\d{0,10}$/.test(val)) {
                                setPhoneNumber(val);
                                setPhoneError(
                                  val.length === 10 || val.length === 0
                                    ? ""
                                    : "Phone number must be 10 digits",
                                );
                              }
                            }}
                            className="pl-12" // padding-left to make space for "+91"
                            placeholder=""
                          />
                        </div>

                        {/* Error message */}
                        {phoneError && (
                          <p className="text-sm text-red-500 mt-1">{phoneError}</p>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-4 items-center gap-4">
                      <Label htmlFor="payment_mode" className="text-right">
                        Payment Mode
                      </Label>
                      <Select value={paymentMode} onValueChange={setPaymentMode}>
                        <SelectTrigger className="col-span-3">
                          <SelectValue placeholder="Select mode" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="NEFT">NEFT</SelectItem>
                          <SelectItem value="RTGS">RTGS</SelectItem>
                          <SelectItem value="FT">FT</SelectItem>
                          <SelectItem value="IMPS">IMPS</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="grid grid-cols-4 items-center gap-4">
                      <Label htmlFor="beneAccountName" className="text-right">
                        Bank A/c Name
                      </Label>
                      <Input
                        id="beneAccountName"
                        value={beneAccountName}
                        onChange={(e) => setBeneAccountName(e.target.value)}
                        className="col-span-3"
                        placeholder="Name on Bank Account"
                      />
                    </div>
                    <div className="grid grid-cols-4 items-center gap-4">
                      <Label htmlFor="beneAccountNo" className="text-right">
                        Account No
                      </Label>
                      <Input
                        id="beneAccountNo"
                        value={beneAccountNo}
                        onChange={(e) =>
                          setBeneAccountNo(e.target.value.replace(/\D/g, ""))
                        }
                        className="col-span-3"
                        placeholder="Account Number"
                        maxLength={20}
                      />
                    </div>
                    <div className="grid grid-cols-4 items-center gap-4">
                      <Label htmlFor="beneIfsc" className="text-right">
                        IFSC Code
                      </Label>
                      <Input
                        id="beneIfsc"
                        value={beneIfsc}
                        onChange={(e) =>
                          setBeneIfsc(
                            e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""),
                          )
                        }
                        className="col-span-3 uppercase"
                        placeholder="11-digit IFSC"
                        maxLength={11}
                      />
                    </div>
                  </>
                )}
                {activeTab !== "vendors" && (
                  <>
                    <div className="grid grid-cols-4 items-center gap-4">
                      <Label htmlFor="userName" className="text-right">
                        Name
                      </Label>
                      <Input
                        id="userName"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        className="col-span-3"
                        placeholder="User Name"
                      />
                    </div>
                    <div className="grid grid-cols-4 items-center gap-4">
                      <Label htmlFor="password" className="text-right">
                        Password
                      </Label>
                    {editingUser ? (
                      <Input
                        id="password"
                        type="password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className="col-span-3"
                        placeholder="Leave blank to keep current password"
                      />
                    ) : (
                      <Input
                        id="password"
                        type="password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className="col-span-3"
                      />
                    )}
                  </div>
                  </>
                )}
                {activeTab !== "vendors" && (
                  <>
                  <div className="grid grid-cols-4 items-center gap-4">
                    <Label htmlFor="role" className="text-right">
                      Role
                    </Label>
                    <Select value={role} onValueChange={setRole}>
                      <SelectTrigger className="col-span-3">
                        <SelectValue placeholder="Select a role" />
                      </SelectTrigger>
                      <SelectContent className="max-h-[300px] overflow-y-auto shadow-xl">
                        {roles.map((r) => (
                          <SelectItem key={r.id} value={String(r.id)}>
                            {r.role}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="grid grid-cols-4 items-center gap-4">
                    <Label htmlFor="location" className="text-right">
                      Location
                    </Label>
                    <Select value={location} onValueChange={setLocation}>
                      <SelectTrigger className="col-span-3">
                        <SelectValue placeholder="Select location" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Ahmedabad">Ahmedabad</SelectItem>
                        <SelectItem value="Delhi">Delhi</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  </>
                )}

                <div className="mt-4 flex items-center justify-between">
                  {editingUser && (
                    <DeleteConfirmationDialog
                      open={deleteDialogOpen}
                      onOpenChange={setDeleteDialogOpen}
                      onConfirm={handleDeleteUser}
                      itemName={activeTab === "vendors" ? "Vendor" : "User"}
                      strict={true}
                      confirmPhrase={
                        activeTab === "vendors"
                          ? "delete vendor permanently"
                          : "delete user permanently"
                      }
                    />
                  )}
                  <div className="ml-auto">
                    <Button onClick={handleSaveUser}>
                      {editingUser
                        ? "Save"
                        : activeTab === "vendors"
                          ? "Create Vendor"
                          : "Create User"}
                    </Button>
                  </div>
                </div>
              </div>
            </DialogContent>
          </Dialog>
        </div>
        <Tabs
          defaultValue="users"
          value={activeTab}
          onValueChange={handleTabChange}
          className="w-full"
        >
          <TabsList className="w-full">
            <TabsTrigger value="users" className="flex-1">
              Users
            </TabsTrigger>
            <TabsTrigger value="vendors" className="flex-1">
              Vendors
            </TabsTrigger>
            {useStore((state) => state.user?.is_super_admin) && (
              <TabsTrigger value="access-requests" className="flex-1">
                Access Requests
              </TabsTrigger>
            )}
          </TabsList>

          <TabsContent value="users">
            <div className="mb-4 flex flex-col gap-3 rounded-xl border border-slate-300 bg-card p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
              <Input
                type="search"
                placeholder="Search users by email..."
                aria-label="Search users by email"
                value={userEmailSearchTerm}
                onChange={(e) => setUserEmailSearchTerm(e.target.value)}
                className="w-full border-slate-400 bg-background focus-visible:border-slate-600 focus-visible:ring-slate-400 sm:max-w-md dark:border-slate-600 dark:focus-visible:border-slate-400"
              />
              <div className="text-base text-slate-800 dark:text-slate-200">
                <span className="font-medium text-foreground">
                  {filteredUsers.length}
                </span>{" "}
                {filteredUsers.length === 1 ? "user" : "users"}
              </div>
            </div>
            {loading ? (
              <div className="space-y-2">
                <Skeleton className="h-10 w-1/3" />
                <div className="rounded-md border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>
                          <Skeleton className="h-4 w-24" />
                        </TableHead>
                        <TableHead>
                          <Skeleton className="h-4 w-16" />
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {[...Array(5)].map((_, i) => (
                        <TableRow key={i}>
                          <TableCell>
                            <Skeleton className="h-4 w-48" />
                          </TableCell>
                          <TableCell>
                            <Skeleton className="h-4 w-20" />
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </div>
            ) : (
              <div className="w-full overflow-hidden rounded-xl border border-slate-300 bg-card shadow-sm animate-in fade-in duration-300">
                <Table className="w-full min-w-[900px] table-fixed text-base">
                  <TableHeader>
                    {table.getHeaderGroups().map((headerGroup) => (
                      <TableRow
                        key={headerGroup.id}
                        className="border-b-2 border-slate-300 bg-slate-100 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900"
                      >
                        {headerGroup.headers.map((header) => (
                          <TableHead
                            key={header.id}
                            style={{
                              width: header.getSize(),
                              transform:
                                header.column.id === "role"
                                  ? "translateX(10px)"
                                  : header.column.id === "is_super_admin"
                                    ? "translateX(-10px)"
                                    : undefined,
                            }}
                            className={`h-12 text-sm font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200 ${
                              header.column.id === "is_super_admin"
                                ? "text-center"
                                : ""
                            }`}
                          >
                            {flexRender(
                              header.column.columnDef.header,
                              header.getContext(),
                            )}
                          </TableHead>
                        ))}
                      </TableRow>
                    ))}
                  </TableHeader>
                  <TableBody>
                    {table.getRowModel().rows.length ? (
                      table.getRowModel().rows.map((row) => (
                        <TableRow
                          key={row.id}
                          onClick={() => handleOpenDialog(row.original)}
                          className={`cursor-pointer border-b border-slate-300 odd:bg-background even:bg-slate-50 dark:border-slate-700 ${
                            row.original.status === "blocked"
                              ? "border-b-2 border-rose-200 odd:bg-rose-50 even:bg-rose-50 hover:bg-rose-100 dark:border-rose-900 dark:odd:bg-rose-950/40 dark:even:bg-rose-950/40 dark:hover:bg-rose-950/70"
                              : "hover:bg-sky-50 dark:even:bg-slate-900/40 dark:hover:bg-slate-800"
                          }`}
                        >
                          {row.getVisibleCells().map((cell) => (
                            <TableCell
                              key={cell.id}
                              style={{
                                width: cell.column.getSize(),
                                transform:
                                  cell.column.id === "role"
                                    ? "translateX(10px)"
                                    : cell.column.id === "is_super_admin"
                                      ? "translateX(-10px)"
                                      : undefined,
                              }}
                              className={`${
                                cell.column.id === "actions"
                                  ? "py-2 pl-2 pr-3 text-right text-base"
                                  : "py-4 text-base text-slate-950 dark:text-slate-100"
                              } ${
                                cell.column.id === "is_super_admin"
                                  ? "text-center"
                                  : ""
                              } ${
                                cell.column.id === "email" &&
                                row.original.status === "blocked"
                                  ? "border-l-4 border-l-rose-500 dark:border-l-rose-400"
                                  : ""
                              }`}
                            >
                              {flexRender(
                                cell.column.columnDef.cell,
                                cell.getContext(),
                              )}
                            </TableCell>
                          ))}
                        </TableRow>
                      ))
                    ) : (
                      <TableRow>
                        <TableCell
                          colSpan={columns.length}
                          className="h-28 text-center text-base text-slate-700 dark:text-slate-300"
                        >
                          No users match your search.
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </div>
            )}
          </TabsContent>
          <TabsContent value="vendors">
            {loadingVendors ? (
              <div className="space-y-2">
                <Skeleton className="h-10 w-1/3" />
                <div className="rounded-md border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>
                          <Skeleton className="h-4 w-24" />
                        </TableHead>
                        <TableHead>
                          <Skeleton className="h-4 w-24" />
                        </TableHead>
                        <TableHead>
                          <Skeleton className="h-4 w-24" />
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {[...Array(5)].map((_, i) => (
                        <TableRow key={i}>
                          <TableCell>
                            <Skeleton className="h-4 w-32" />
                          </TableCell>
                          <TableCell>
                            <Skeleton className="h-4 w-32" />
                          </TableCell>
                          <TableCell>
                            <Skeleton className="h-4 w-32" />
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </div>
            ) : (
              <div className="w-full overflow-x-auto rounded-xl border border-slate-300 bg-card shadow-sm animate-in fade-in duration-300">
                <Table className="w-full min-w-[900px] table-fixed text-base">
                  <TableHeader>
                    {vendorTable.getHeaderGroups().map((headerGroup) => (
                      <TableRow
                        key={headerGroup.id}
                        className="border-b-2 border-slate-300 bg-slate-100 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900"
                      >
                        {headerGroup.headers.map((header) => (
                          <TableHead
                            key={header.id}
                            style={{ width: header.getSize() }}
                            className="h-12 text-sm font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200"
                          >
                            {flexRender(
                              header.column.columnDef.header,
                              header.getContext(),
                            )}
                          </TableHead>
                        ))}
                      </TableRow>
                    ))}
                  </TableHeader>
                  <TableBody>
                    {vendorTable.getRowModel().rows.length ? (
                      vendorTable.getRowModel().rows.map((row) => (
                        <TableRow
                          key={row.id}
                          onClick={() => handleOpenDialog(row.original)}
                          className="cursor-pointer border-b border-slate-300 odd:bg-background even:bg-slate-50 hover:bg-sky-50 dark:border-slate-700 dark:even:bg-slate-900/40 dark:hover:bg-slate-800"
                        >
                          {row.getVisibleCells().map((cell) => (
                            <TableCell
                              key={cell.id}
                              style={{ width: cell.column.getSize() }}
                              className="py-4 text-base text-slate-950 dark:text-slate-100"
                            >
                              {flexRender(
                                cell.column.columnDef.cell,
                                cell.getContext(),
                              )}
                            </TableCell>
                          ))}
                        </TableRow>
                      ))
                    ) : (
                      <TableRow>
                        <TableCell
                          colSpan={vendorColumns.length}
                          className="h-28 text-center text-base text-slate-700 dark:text-slate-300"
                        >
                          No vendors found.
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </div>
            )}
          </TabsContent>
          {userIsSuperAdmin && (
            <TabsContent value="access-requests">
              <div className="space-y-4">
                <div className="flex gap-4">
                  <Input
                    placeholder="Search email or name..."
                    value={requestSearchTerm}
                    onChange={(e) => setRequestSearchTerm(e.target.value)}
                    aria-label="Search access requests by email or name"
                    className="flex-1 border-slate-400 focus-visible:border-slate-600 focus-visible:ring-slate-400 dark:border-slate-600 dark:focus-visible:border-slate-400"
                  />
                  <Select
                    value={requestStatusFilter}
                    onValueChange={setRequestStatusFilter}
                  >
                    <SelectTrigger className="w-40 border-slate-400 dark:border-slate-600">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All</SelectItem>
                      <SelectItem value="pending">Pending</SelectItem>
                      <SelectItem value="approved">Approved</SelectItem>
                      <SelectItem value="blocked">Blocked</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {loadingRequests ? (
                  <div className="space-y-2">
                    {[...Array(3)].map((_, i) => (
                      <Skeleton key={i} className="h-20 w-full" />
                    ))}
                  </div>
                ) : (
                  <div className="space-y-2">
                    {accessRequests.length === 0 ? (
                      <div className="rounded-xl border border-slate-300 bg-slate-50 py-8 text-center text-base text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
                        No access requests found
                      </div>
                    ) : (
                      accessRequests.map((req) => (
                        <div
                          key={req.id}
                          className={`flex items-center justify-between rounded-xl border p-4 ${
                            req.status === "pending"
                              ? "border-amber-300 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/30"
                              : req.status === "approved"
                                ? "border-emerald-300 bg-emerald-50 dark:border-emerald-800 dark:bg-emerald-950/30"
                                : "border-rose-300 bg-rose-50 dark:border-rose-800 dark:bg-rose-950/30"
                          }`}
                        >
                          <div className="flex-1">
                            <div className="text-base font-semibold text-slate-950 dark:text-slate-100">
                              {req.email}
                            </div>
                            <div className="text-sm text-slate-700 dark:text-slate-300">
                              {req.display_name}
                            </div>
                            <div className="mt-1 text-sm text-slate-700 dark:text-slate-300">
                              Requested: {new Date(req.requested_at).toLocaleDateString()}
                            </div>
                            <Badge
                              variant="outline"
                              className={`mt-2 px-3 py-1 text-sm font-semibold capitalize ${
                                req.status === "pending"
                                  ? "border-amber-400 bg-amber-100 text-amber-950 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100"
                                  : req.status === "approved"
                                    ? "border-emerald-400 bg-emerald-100 text-emerald-950 dark:border-emerald-700 dark:bg-emerald-950 dark:text-emerald-100"
                                    : "border-rose-400 bg-rose-100 text-rose-950 dark:border-rose-700 dark:bg-rose-950 dark:text-rose-100"
                              }`}
                            >
                              {req.status === "pending" ? (
                                <Clock3 className="mr-1 h-3.5 w-3.5" />
                              ) : req.status === "approved" ? (
                                <CheckCircle2 className="mr-1 h-3.5 w-3.5" />
                              ) : (
                                <Ban className="mr-1 h-3.5 w-3.5" />
                              )}
                              {req.status}
                            </Badge>
                          </div>

                          {req.status === "pending" && (
                            <div className="flex gap-2 items-end">
                              <div className="flex flex-col gap-2">
                                <Select value={selectedRole} onValueChange={setSelectedRole}>
                                  <SelectTrigger className="w-40">
                                    <SelectValue placeholder="Select role" />
                                  </SelectTrigger>
                                  <SelectContent>
                                    {roles.map((r) => (
                                      <SelectItem key={r.id} value={String(r.id)}>
                                        {r.role}
                                      </SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                                <div className="flex gap-2">
                                  <Button
                                    size="sm"
                                    onClick={() => handleApproveRequest(req.id)}
                                    disabled={processingRequestId === req.id || !selectedRole}
                                  >
                                    Approve
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="destructive"
                                    onClick={() => handleBlockRequest(req.id)}
                                    disabled={processingRequestId === req.id}
                                  >
                                    Block
                                  </Button>
                                </div>
                              </div>
                            </div>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>
            </TabsContent>
          )}
        </Tabs>
      </main>
    </div>
  );
}
