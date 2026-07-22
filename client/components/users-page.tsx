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
    if (!term) return users;
    return users.filter(
      (user) =>
        user.name?.toLowerCase().includes(term) ||
        user.phoneNumber?.toLowerCase().includes(term) ||
        user.email?.toLowerCase().includes(term) ||
        String(user.role).includes(term),
    );
  }, [users, searchTerm]);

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
      cell: ({ row }) => <span>{row.getValue("name")}</span>,
    },
    {
      accessorKey: "phone_number",
      header: "Phone",
      cell: ({ row }) => <span>{row.getValue("phone_number")}</span>,
    },
    {
      accessorKey: "email",
      header: "Email",
      cell: ({ row }) => <span>{row.getValue("email")}</span>,
    },
    {
      accessorKey: "created_at",
      header: "Created At",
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
      cell: ({ row }) => <span>{row.getValue("email")}</span>,
    },
    {
      accessorKey: "role",
      header: "Role",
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
        return <Badge variant="outline">{roleLabel}</Badge>;
      },
    },
    {
      accessorKey: "created_at",
      header: "Created At",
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
          </TabsList>

          <TabsContent value="users">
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
              <div className="rounded-md border animate-in fade-in duration-300 w-full overflow-x-auto">
                <Table className="w-full">
                  <TableHeader>
                    {table.getHeaderGroups().map((headerGroup) => (
                      <TableRow key={headerGroup.id}>
                        {headerGroup.headers.map((header) => (
                          <TableHead key={header.id}>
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
                        >
                          {row.getVisibleCells().map((cell) => (
                            <TableCell key={cell.id}>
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
                        <TableCell colSpan={columns.length} className="text-center">
                          No users found.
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
              <div className="rounded-md border animate-in fade-in duration-300 w-full overflow-x-auto">
                <Table className="w-full">
                  <TableHeader>
                    {vendorTable.getHeaderGroups().map((headerGroup) => (
                      <TableRow key={headerGroup.id}>
                        {headerGroup.headers.map((header) => (
                          <TableHead key={header.id}>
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
                          className="cursor-pointer hover:bg-muted"
                        >
                          {row.getVisibleCells().map((cell) => (
                            <TableCell key={cell.id}>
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
                          className="text-center"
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
        </Tabs>
      </main>
    </div>
  );
}
