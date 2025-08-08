"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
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
import { ProductSizesService } from "@/middleware";
import {
  ColumnDef,
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  useReactTable,
} from "@tanstack/react-table";

export default function SizesPage() {
  const [sizes, setSizes] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [newSize, setNewSize] = useState("");
  const [deletingSize, setDeletingSize] = useState<any | null>(null);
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
      const res = await ProductSizesService.getSizes();
      setSizes(res ?? []);
    } catch (error) {
      console.error("Failed to fetch sizes", error);
      toast.error("Failed to fetch product sizes");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const filteredSizes = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    if (!term) return sizes;
    return sizes.filter((s) => s.name?.toLowerCase().includes(term));
  }, [sizes, searchTerm]);

  const handleCreateSize = async () => {
    try {
      await ProductSizesService.postProductSizeCreate({ name: newSize });
      toast.success("Product size created successfully");
      setNewSize("");
      setDialogOpen(false);
      await loadData();
    } catch (error) {
      console.error("Size creation failed", error);
      toast.error("Failed to create size");
    }
  };

  const handleDeleteSize = async () => {
    if (!deletingSize) return;
    try {
      await ProductSizesService.deleteProductSizeDelete(deletingSize.id);
      toast.success("Product size deleted successfully");
      setDeletingSize(null);
      setDeleteDialogOpen(false);
      await loadData();
    } catch (error) {
      console.error("Failed to delete size", error);
      toast.error("Failed to delete size");
    }
  };

  const columns: ColumnDef<any>[] = [
    {
      accessorKey: "name",
      header: "Size",
      cell: ({ row }) => <span>{row.getValue("name")}</span>,
    },
    {
      id: "actions",
      header: "",
      cell: ({ row }) => {
        const size = row.original;
        return (
          <div className="flex justify-end">
            <DeleteConfirmationDialog
              open={deletingSize?.id === size.id && deleteDialogOpen}
              onOpenChange={(open) => {
                setDeletingSize(open ? size : null);
                setDeleteDialogOpen(open);
              }}
              onConfirm={handleDeleteSize}
              itemName={size.name}
              strict={true}
              confirmPhrase="delete size permanently"
            />
          </div>
        );
      },
    },
  ];

  const table = useReactTable({
    data: filteredSizes,
    columns,
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
  });

  return (
    <div className="min-h-screen flex flex-col">
      <main className="container py-8 flex-1">
        <div className="flex justify-between items-center mb-4">
          <h1 className="text-2xl font-bold">Product Sizes</h1>
          <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
            <DialogTrigger asChild>
              <Button onClick={() => setDialogOpen(true)}>Create Size</Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Create a New Size</DialogTitle>
              </DialogHeader>
              <div className="grid gap-4 py-4">
                <div className="grid grid-cols-4 items-center gap-4">
                  <Label htmlFor="size" className="text-right">
                    Size
                  </Label>
                  <Input
                    id="size"
                    value={newSize}
                    placeholder="Enter size name"
                    onChange={(e) => setNewSize(e.target.value)}
                    className="col-span-3"
                  />
                </div>
                <div className="flex justify-end">
                  <Button onClick={handleCreateSize}>Create</Button>
                </div>
              </div>
            </DialogContent>
          </Dialog>
        </div>

        {loading ? (
          <div className="space-y-4">
            <Skeleton className="h-10 w-1/3" />
            <div className="border rounded-md p-4 space-y-2">
              {[...Array(5)].map((_, i) => (
                <div key={i} className="flex justify-between items-center">
                  <Skeleton className="h-4 w-1/3" />
                  <Skeleton className="h-8 w-20" />
                </div>
              ))}
            </div>
          </div>
        ) : filteredSizes.length === 0 ? (
          <div className="mt-10 text-center text-muted-foreground">
            {searchTerm
              ? "No sizes match your search."
              : "No sizes found in the database."}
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
                          header.getContext()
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
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </main>
    </div>
  );
}
