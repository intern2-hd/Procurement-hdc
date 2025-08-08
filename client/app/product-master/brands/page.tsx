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
import { ProductBrandsService } from "@/middleware";
import {
  ColumnDef,
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  useReactTable,
} from "@tanstack/react-table";

export default function BrandsPage() {
  const [brands, setBrands] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [brandName, setBrandName] = useState("");
  const [deletingBrand, setDeletingBrand] = useState<any | null>(null);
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
      const res = await ProductBrandsService.getBrands();
      setBrands(res ?? []);
    } catch (error) {
      console.error("Failed to fetch brands", error);
      toast.error("Failed to fetch brands");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const filteredBrands = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    if (!term) return brands;
    return brands.filter((b) => b.name?.toLowerCase().includes(term));
  }, [brands, searchTerm]);

  const handleCreateBrand = async () => {
    try {
      const asdf = await ProductBrandsService.postProductBrandCreate({
        name: brandName,
      });
      toast.success("Brand created successfully");
      setBrandName("");
      setDialogOpen(false);
      await loadData();
    } catch (error) {
      console.error("Brand creation failed", error);
      toast.error("Failed to create brand");
    }
  };

  const handleDeleteBrand = async () => {
    if (!deletingBrand) return;
    try {
      await ProductBrandsService.deleteProductBrandDelete(deletingBrand.id);
      toast.success("Brand deleted successfully");
      setDeletingBrand(null);
      setDeleteDialogOpen(false);
      await loadData();
    } catch (error) {
      console.error("Failed to delete brand", error);
      toast.error("Failed to delete brand");
    }
  };

  const columns: ColumnDef<any>[] = [
    {
      accessorKey: "name",
      header: "Brand Name",
      cell: ({ row }) => <span>{row.getValue("name")}</span>,
    },
    {
      id: "actions",
      header: "",
      cell: ({ row }) => {
        const brand = row.original;
        return (
          <div className="flex justify-end">
            <DeleteConfirmationDialog
              open={deletingBrand?.id === brand.id && deleteDialogOpen}
              onOpenChange={(open) => {
                setDeletingBrand(open ? brand : null);
                setDeleteDialogOpen(open);
              }}
              onConfirm={handleDeleteBrand}
              itemName={brand.name}
              strict={true}
              confirmPhrase="delete brand permanently"
            />
          </div>
        );
      },
    },
  ];

  const table = useReactTable({
    data: filteredBrands,
    columns,
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
  });

  return (
    <div className="min-h-screen flex flex-col">
      <main className="container py-8 flex-1">
        <div className="flex justify-between items-center mb-4">
          <h1 className="text-2xl font-bold">Brands</h1>
          <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
            <DialogTrigger asChild>
              <Button onClick={() => setDialogOpen(true)}>Create Brand</Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Create a New Brand</DialogTitle>
              </DialogHeader>
              <div className="grid gap-4 py-4">
                <div className="grid grid-cols-4 items-center gap-4">
                  <Label htmlFor="brand" className="text-right">
                    Brand Name
                  </Label>
                  <Input
                    id="brand"
                    value={brandName}
                    onChange={(e) => setBrandName(e.target.value)}
                    className="col-span-3"
                  />
                </div>
                <div className="flex justify-end">
                  <Button onClick={handleCreateBrand}>Create</Button>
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
        ) : filteredBrands.length === 0 ? (
          <div className="mt-10 text-center text-muted-foreground">
            {searchTerm
              ? "No brands match your search."
              : "No brands found in the database."}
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
    </div>
  );
}
