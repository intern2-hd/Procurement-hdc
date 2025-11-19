"use client";

import { useRouter } from "next/navigation";
import { useState, useMemo } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

import {
  Table,
  TableHeader,
  TableRow,
  TableHead,
  TableBody,
  TableCell
} from "@/components/ui/table";

import { Skeleton } from "@/components/ui/skeleton";
import { formatDateGlobal } from "./ui/GlobalDateFormat";



export default function GateEntryList({
  entries,
  isLoading,
  page,
  totalPages,
  setPage,
  reload,
}) {
  const router = useRouter();

  // 🔎 SEARCH TEXT
  const [searchText, setSearchText] = useState("");

  // 🔃 SORTING (asc / desc)
  const [sortOrder, setSortOrder] = useState("asc"); // asc | desc

  // ----------------------------------------------
  // 🔍 FILTER + SORT ENTRIES
  // ----------------------------------------------
  const filteredEntries = useMemo(() => {
    let list = [...entries];

    // 🔍 SEARCH FILTER
    if (searchText.trim() !== "") {
      const t = searchText.toLowerCase();

      list = list.filter((e) =>
        e.vendor_name?.toLowerCase().includes(t) ||
        e.bill_no?.toLowerCase().includes(t) ||
        e.po_number?.toLowerCase().includes(t) ||
        e.gate_entry_no?.toLowerCase().includes(t) ||
        String(e.id).includes(t)
      );
    }

    // 🔽 SORTING BY ENTRY NO
    list.sort((a, b) => {
      if (sortOrder === "asc") return a.id - b.id;
      return b.id - a.id;
    });

    return list;
  }, [entries, searchText, sortOrder]);

  return (
    <div className="p-4 sm:p-6">

      {/* HEADER */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
        <h1 className="text-2xl sm:text-3xl font-bold">Gate Entry Points</h1>

        <Button
          className="w-full sm:w-auto"
          onClick={() => router.push("/procurement/add-gate-entry")}
        >
          + Add Gate Entry
        </Button>
      </div>

      {/* 🔍 FILTER BAR */}
      <div className="flex flex-col sm:flex-row gap-3 mb-5">

        {/* Search Input */}
        <Input
          placeholder="Search Vendor / Bill / PO / Entry No"
          value={searchText}
          onChange={(e) => setSearchText(e.target.value)}
          className="w-full sm:w-1/2"
        />

        {/* Sort Button */}
        <Button
          variant="outline"
          className="w-full sm:w-40"
          onClick={() =>
            setSortOrder(sortOrder === "asc" ? "desc" : "asc")
          }
        >
          Sort Entry No: {sortOrder === "asc" ? "↑ ASC" : "↓ DESC"}
        </Button>
      </div>

      {/* DESKTOP TABLE */}
      <div className="hidden sm:block border rounded-lg overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Entry No</TableHead>
              <TableHead>Parcel-Name</TableHead>
              <TableHead>Packets</TableHead>
              <TableHead>Bill No</TableHead>
              <TableHead>PO Number</TableHead>
              <TableHead>Remarks</TableHead>
              <TableHead>Received Date</TableHead>
            </TableRow>
          </TableHeader>

          <TableBody>
            {isLoading ? (
              [...Array(5)].map((_, i) => (
                <TableRow key={i}>
                  {[...Array(7)].map((_, j) => (
                    <TableCell key={j}>
                      <Skeleton className="h-5 w-24" />
                    </TableCell>
                  ))}
                </TableRow>
              ))
            ) : (
              <>
                {filteredEntries.map((e) => (
                  <TableRow
  key={e.id}
  className="cursor-pointer hover:bg-gray-100 transition dark:hover:bg-gray-800"
  onClick={() => router.push(`/procurement/process/${e.id}`)}
>

                    <TableCell>{e.gate_entry_no}</TableCell>
                    <TableCell>{e.vendor_name}</TableCell>
                    <TableCell>{e.no_of_packets}</TableCell>
                    <TableCell>{e.bill_no}</TableCell>
                    <TableCell>{e.po_number || "-"}</TableCell>
                    <TableCell>{e.remarks || e.document_remarks || "-"}</TableCell>
                    <TableCell>{formatDateGlobal(e.created_at)}</TableCell>
                  </TableRow>
                ))}

                {filteredEntries.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={7} className="text-center py-6 text-gray-500">
                      No entries found
                    </TableCell>
                  </TableRow>
                )}
              </>
            )}
          </TableBody>
        </Table>
      </div>

      {/* MOBILE CARD VIEW */}
      <div className="sm:hidden space-y-4">
        {isLoading
          ? [...Array(4)].map((_, i) => (
              <div key={i} className="border rounded-lg p-4 space-y-3 bg-white shadow-sm">
                <Skeleton className="h-5 w-32" />
                <Skeleton className="h-4 w-40" />
                <Skeleton className="h-4 w-24" />
                <Skeleton className="h-4 w-32" />
              </div>
            ))
          : filteredEntries.map((e) => (
<div
  key={e.id}
  className="border rounded-lg p-4 bg-white shadow-sm cursor-pointer active:scale-[0.98] transition"
  onClick={() => router.push(`/procurement/process/${e.id}`)}
>
                <div className="flex justify-between">
                  <span className="font-semibold text-gray-800 dark:text-gray-500">
                    Entry #{e.gate_entry_no}
                  </span>
                  <span className="text-xs text-gray-500 dark:text-gray-500">
                    {formatDateGlobal(e.created_at)}
                  </span>
                </div>

                <div className="mt-2 text-sm space-y-1 text-gray-600 dark:text-gray-500">
                  <p ><span className="font-semibold dark:text-gray-600">Vendor:</span> {e.vendor_name}</p>
                  <p><span className="font-semibold dark:text-gray-600">Packets:</span> {e.no_of_packets}</p>
                  <p><span className="font-semibold dark:text-gray-600">Bill No:</span> {e.bill_no}</p>
                  <p><span className="font-semibold dark:text-gray-600">PO No:</span> {e.po_number || "—"}</p>
                  <p><span className="font-semibold dark:text-gray-600">Remarks:</span> {e.remarks || "—"}</p>
                </div>
              </div>
            ))}

        {!isLoading && filteredEntries.length === 0 && (
          <p className="text-center text-gray-500">No entries found</p>
        )}
      </div>

      {/* PAGINATION */}
      <div className="flex flex-col sm:flex-row justify-center items-center gap-4 mt-6">
        <Button
          variant="outline"
          disabled={page <= 1}
          onClick={() => setPage(page - 1)}
          className="w-full sm:w-auto"
        >
          Previous
        </Button>

        <span className="text-sm text-center">
          Page {page} / {totalPages}
        </span>

        <Button
          variant="outline"
          disabled={page >= totalPages}
          onClick={() => setPage(page + 1)}
          className="w-full sm:w-auto"
        >
          Next
        </Button>
      </div>
    </div>
  );
}
