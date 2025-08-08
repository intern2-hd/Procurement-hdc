"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { DeleteConfirmationDialog } from "@/components/ui/confirm-delete";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import useSearchStore from "@/stores/searchStore";
import useStore from "@/stores/authStore";
import { ProductFabricsService } from "@/middleware";
import {
  ColumnDef,
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  useReactTable,
} from "@tanstack/react-table";

export default function ProductFabricPage() {
  const [fabrics, setFabrics] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [editingFabric, setEditingFabric] = useState<any | null>(null);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [deletingFabric, setDeletingFabric] = useState<any | null>(null);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const router = useRouter();

  const validationToken = useStore((state) => state.validationToken);
  const searchTerm = useSearchStore((state) => state.searchTerm);

  const loadData = async () => {
    setLoading(true);
    const valid = await validationToken();
    if (!valid) {
      router.push("/auth/login");
      return;
    }
    try {
      const res = await ProductFabricsService.getProductFabrics();
      setFabrics(res ?? []);
    } catch (error) {
      toast.error("Failed to fetch product fabrics");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const filteredFabrics = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    if (!term) return fabrics;
    return fabrics.filter((f) => f.name?.toLowerCase().includes(term));
  }, [fabrics, searchTerm]);

  const handleCreateFabric = async () => {
    try {
      await ProductFabricsService.postProductFabricCreate({
        name,
        description,
        code,
      });

      toast.success("Fabric created");
      resetForm();
      setDialogOpen(false);
      await loadData();
    } catch (error) {
      toast.error("Failed to create fabric");
    }
  };

  const handleUpdateFabric = async () => {
    if (!editingFabric) return;
    try {
      await ProductFabricsService.patchProductFabricEdit({
        id: editingFabric.id,
        name,
        code,
        description,
      });
      toast.success("Fabric updated");
      resetForm();
      setEditingFabric(null);
      setEditDialogOpen(false);
      await loadData();
    } catch (error) {
      toast.error("Failed to update fabric");
    }
  };

  const handleDeleteFabric = async () => {
    if (!deletingFabric) return;
    try {
      await ProductFabricsService.deleteProductFabricDelete(deletingFabric.id);
      toast.success("Fabric deleted");
      setDeletingFabric(null);
      setDeleteDialogOpen(false);
      await loadData();
    } catch (error) {
      toast.error("Failed to delete fabric");
    }
  };

  const startEditing = (fabric: any) => {
    setEditingFabric(fabric);
    setCode(fabric.code || "");
    setName(fabric.name || "");
    setDescription(fabric.description || "");
    setEditDialogOpen(true);
  };

  const resetForm = () => {
    setCode("");
    setName("");
    setDescription("");
  };

  const columns: ColumnDef<any>[] = [
    {
      accessorKey: "code",
      header: "Code",
      cell: ({ row }) => <span>{row.getValue("code")}</span>,
    },
    {
      accessorKey: "name",
      header: "Name",
      cell: ({ row }) => <span>{row.getValue("name")}</span>,
    },
    {
      accessorKey: "description",
      header: "Description",
      cell: ({ row }) => <span>{row.getValue("description")}</span>,
    },
    {
      id: "actions",
      header: "",
      cell: ({ row }) => {
        const fabric = row.original;
        return (
          <div className="flex gap-2 justify-end">
            <Button
              variant="outline"
              size="sm"
              onClick={() => startEditing(fabric)}
            >
              Edit
            </Button>

            <DeleteConfirmationDialog
              open={deletingFabric?.id === fabric.id && deleteDialogOpen}
              onOpenChange={(open) => {
                setDeletingFabric(open ? fabric : null);
                setDeleteDialogOpen(open);
              }}
              onConfirm={handleDeleteFabric}
              itemName={fabric.name}
              strict={true}
              confirmPhrase="delete fabric permanently"
            />
          </div>
        );
      },
    },
  ];

  const table = useReactTable({
    data: filteredFabrics,
    columns,
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
  });

  return (
    <div className="min-h-screen flex flex-col">
      <main className="container py-8 flex-1">
        <div className="flex justify-between items-center mb-4">
          <h1 className="text-2xl font-bold">Product Fabrics</h1>
          <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
            <DialogTrigger asChild>
              <Button>Create Fabric</Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Create a New Fabric</DialogTitle>
              </DialogHeader>
              <div className="grid gap-4 py-4">
                <div className="grid grid-cols-4 items-center gap-4">
                  <Label htmlFor="code">Code</Label>
                  <Input
                    id="code"
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    className="col-span-3"
                  />
                </div>
                <div className="grid grid-cols-4 items-center gap-4">
                  <Label htmlFor="name">Name</Label>
                  <Input
                    id="name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="col-span-3"
                  />
                </div>
                <div className="grid grid-cols-4 items-center gap-4">
                  <Label htmlFor="description">Description</Label>
                  <Input
                    id="description"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    className="col-span-3"
                  />
                </div>
                <div className="flex justify-end">
                  <Button onClick={handleCreateFabric}>Create</Button>
                </div>
              </div>
            </DialogContent>
          </Dialog>
        </div>

        {loading ? (
          <Skeleton className="h-48 w-full rounded-md" />
        ) : filteredFabrics.length === 0 ? (
          <div className="mt-10 text-center text-muted-foreground">
            {searchTerm
              ? "No fabrics match your search."
              : "No fabrics found in the database."}
          </div>
        ) : (
          <div className="rounded-md border animate-in fade-in duration-300">
            <Table>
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
                {table.getRowModel().rows.map((row) => (
                  <TableRow key={row.id}>
                    {row.getVisibleCells().map((cell) => (
                      <TableCell key={cell.id}>
                        {flexRender(
                          cell.column.columnDef.cell,
                          cell.getContext(),
                        )}
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </main>

      {/* Edit Dialog */}
      <Dialog open={editDialogOpen} onOpenChange={setEditDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit Fabric</DialogTitle>
          </DialogHeader>
          <div className="grid gap-4 py-4">
            <div className="grid grid-cols-4 items-center gap-4">
              <Label htmlFor="code">Code</Label>
              <Input
                id="code"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                className="col-span-3"
              />
            </div>
            <div className="grid grid-cols-4 items-center gap-4">
              <Label htmlFor="name">Name</Label>
              <Input
                id="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="col-span-3"
              />
            </div>
            <div className="grid grid-cols-4 items-center gap-4">
              <Label htmlFor="description">Description</Label>
              <Input
                id="description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="col-span-3"
              />
            </div>
            <div className="flex justify-end">
              <Button onClick={handleUpdateFabric}>Update</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

    </div>
  );
}
