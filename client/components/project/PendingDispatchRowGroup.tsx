"use client";

import { useMemo, useState } from "react";

import {
  PackageCheck,
  RefreshCcw,
  Truck,
  Clock3,
  User2,
  MapPin,
  Phone,
  Boxes,
  Loader2,
  Search,
} from "lucide-react";

import { toast } from "sonner";

import { TicketServices } from "@/middleware/services/project-house/ticketServices";

interface PendingDispatchRowGroupProps {
  tickets: any[];
  allUsers: any[];
  onRefresh?: () => Promise<void>;
}

export default function PendingDispatchRowGroup({
  tickets = [],
  allUsers = [],
  onRefresh,
}: PendingDispatchRowGroupProps) {
  const [loadingTicketId, setLoadingTicketId] =
    useState<number | null>(null);

  const [selectedOwner, setSelectedOwner] =
    useState<string>("all");

  const [search, setSearch] = useState("");

  // ✅ Unique Owners
  const ownerOptions = useMemo(() => {
    const ownersMap = new Map();

    tickets.forEach((ticket: any) => {
      const owner = allUsers?.find(
        (u: any) => u.id === ticket.owner_id
      );

      if (owner) {
        ownersMap.set(owner.id, owner);
      }
    });

    return Array.from(ownersMap.values());
  }, [tickets, allUsers]);

  // ✅ Filtered Tickets
  const filteredTickets = useMemo(() => {
    return tickets.filter((ticket: any) => {
      const owner = allUsers?.find(
        (u: any) => u.id === ticket.owner_id
      );

      const ownerMatch =
        selectedOwner === "all"
          ? true
          : owner?.email === selectedOwner;

      const searchMatch =
        ticket?.project_name
          ?.toLowerCase()
          ?.includes(search.toLowerCase()) ||
        ticket?.project_id
          ?.toString()
          ?.includes(search) ||
        ticket?.customer_name
          ?.toLowerCase()
          ?.includes(search.toLowerCase());

      return ownerMatch && searchMatch;
    });
  }, [
    tickets,
    allUsers,
    selectedOwner,
    search,
  ]);

  const pendingCount = filteredTickets.length;

  const getUserName = (id: number) => {
    const user = allUsers?.find(
      (u: any) => u.id === id
    );

    return (
      user?.name ||
      user?.full_name ||
      user?.email ||
      "Unknown User"
    );
  };

  const getUserEmail = (id: number) => {
    const user = allUsers?.find(
      (u: any) => u.id === id
    );

    return user?.email || "-";
  };

  const getPendingDays = (
    completionDate: string
  ) => {
    if (!completionDate) return 0;

    const completed = new Date(completionDate);
    const now = new Date();

    const diff =
      now.getTime() - completed.getTime();

    return Math.floor(
      diff / (1000 * 60 * 60 * 24)
    );
  };

  const handleMarkDispatched = async (
    projectId: number
  ) => {
    try {
      setLoadingTicketId(projectId);

      await TicketServices.markTicketDispatched(
        projectId
      );

      toast.success(
        "Ticket marked as dispatched"
      );

      if (onRefresh) {
        await onRefresh();
      }
    } catch (error: any) {
      console.error(error);

      toast.error(
        error?.response?.data?.message ||
          "Failed to mark ticket as dispatched"
      );
    } finally {
      setLoadingTicketId(null);
    }
  };

  return (
    <div className="min-h-screen bg-white dark:bg-neutral-950 text-black dark:text-white transition-colors duration-300">
      {/* Navbar */}
      <div className="sticky top-0 z-20 border-b border-neutral-200 dark:border-neutral-800 bg-white/90 dark:bg-neutral-950/90 backdrop-blur-xl">
        <div className="px-6 py-5 flex flex-col gap-5">
          {/* Top */}
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
            <div>
              <h1 className="text-3xl font-bold tracking-tight">
                Dispatch Dashboard
              </h1>

              <p className="text-neutral-500 dark:text-neutral-400 mt-1 text-sm">
                Manage completed tickets waiting
                for dispatch approval.
              </p>
            </div>

            <div className="flex items-center gap-4 flex-wrap">
              {/* Count */}
              <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-neutral-100 dark:bg-neutral-900 px-5 py-4 min-w-[180px] shadow-xl">
                <div className="text-sm text-neutral-500 dark:text-neutral-400">
                  Pending Dispatch
                </div>

                <div className="mt-2 text-3xl font-bold text-emerald-500">
                  {pendingCount}
                </div>
              </div>

              {/* Refresh */}
              <button
                onClick={onRefresh}
                className="h-[58px] px-5 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white transition-all flex items-center gap-2 font-medium shadow-xl"
              >
                <RefreshCcw className="w-4 h-4" />
                Refresh
              </button>
            </div>
          </div>

          {/* Filters */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Search */}
            <div className="relative">
              <Search className="w-4 h-4 absolute left-4 top-1/2 -translate-y-1/2 text-neutral-400" />

              <input
                type="text"
                placeholder="Search by ticket, project, customer..."
                value={search}
                onChange={(e) =>
                  setSearch(e.target.value)
                }
                className="w-full h-12 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-neutral-100 dark:bg-neutral-900 pl-11 pr-4 outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            {/* Owner Filter */}
            <select
              value={selectedOwner}
              onChange={(e) =>
                setSelectedOwner(e.target.value)
              }
              className="h-12 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-neutral-100 dark:bg-neutral-900 px-4 outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="all">
                All Owners
              </option>

              {ownerOptions.map((owner: any) => (
                <option
                  key={owner.id}
                  value={owner.email}
                >
                  {owner.email}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Main */}
      <div className="p-6">
        {filteredTickets.length === 0 ? (
          <div className="h-[70vh] flex flex-col items-center justify-center text-center">
            <div className="w-24 h-24 rounded-full bg-emerald-500/10 flex items-center justify-center mb-6">
              <PackageCheck className="w-12 h-12 text-emerald-500" />
            </div>

            <h2 className="text-3xl font-bold">
              No Pending Dispatch Tickets
            </h2>

            <p className="text-neutral-500 dark:text-neutral-400 mt-3 max-w-md">
              No tickets found for the current
              filters.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 2xl:grid-cols-2 gap-6">
            {filteredTickets.map(
              (ticket: any) => {
                const pendingDays =
                  getPendingDays(
                    ticket.completion_date
                  );

                return (
                  <div
                    key={ticket.project_id}
                    className="rounded-3xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 overflow-hidden shadow-xl transition-all"
                  >
                    {/* Header */}
                    <div className="border-b border-neutral-200 dark:border-neutral-800 p-6">
                      <div className="flex flex-col xl:flex-row xl:items-start xl:justify-between gap-6">
                        {/* Left */}
                        <div className="space-y-4 flex-1">
                          <div className="flex flex-wrap items-center gap-3">
                            <div className="text-3xl font-bold">
                              #
                              {ticket.project_id}
                            </div>

                            <div className="px-3 py-1 rounded-full text-xs font-medium border border-blue-500/20 bg-blue-500/10 text-blue-500">
                              {ticket.ticket_type}
                            </div>

                            <div className="px-3 py-1 rounded-full text-xs font-medium border border-emerald-500/20 bg-emerald-500/10 text-emerald-500">
                              {ticket.status}
                            </div>

                            {pendingDays > 0 && (
                              <div className="px-3 py-1 rounded-full text-xs font-medium border border-orange-500/20 bg-orange-500/10 text-orange-500">
                                {pendingDays} days
                                pending
                              </div>
                            )}
                          </div>

                          <div>
                            <h2 className="text-2xl font-semibold">
                              {ticket.project_name ||
                                "Untitled Ticket"}
                            </h2>

                            <p className="text-neutral-500 dark:text-neutral-400 mt-2 leading-relaxed">
                              {ticket.remarks ||
                                "No remarks available"}
                            </p>
                          </div>
                        </div>

                        {/* Action */}
                        <button
                          disabled={
                            loadingTicketId ===
                            ticket.project_id
                          }
                          onClick={() =>
                            handleMarkDispatched(
                              ticket.project_id
                            )
                          }
                          className="min-w-[230px] h-[56px] rounded-2xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 transition-all flex items-center justify-center gap-3 font-semibold shadow-xl text-white"
                        >
                          {loadingTicketId ===
                          ticket.project_id ? (
                            <>
                              <Loader2 className="w-5 h-5 animate-spin" />
                              Updating...
                            </>
                          ) : (
                            <>
                              <Truck className="w-5 h-5" />
                              Mark As Dispatched
                            </>
                          )}
                        </button>
                      </div>
                    </div>

                    {/* Body */}
                    <div className="p-6 space-y-6">
                      {/* Stats */}
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                        <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950 p-4">
                          <div className="flex items-center gap-2 text-neutral-500 text-sm">
                            <Clock3 className="w-4 h-4" />
                            Completed On
                          </div>

                          <div className="mt-2 text-lg font-semibold">
                            {ticket.completion_date ||
                              "-"}
                          </div>
                        </div>

                        <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950 p-4">
                          <div className="flex items-center gap-2 text-neutral-500 text-sm">
                            <User2 className="w-4 h-4" />
                            Owner
                          </div>

                          <div className="mt-2 font-semibold">
                            {getUserName(
                              ticket.owner_id
                            )}
                          </div>

                          <div className="text-sm text-neutral-500 mt-1 truncate">
                            {getUserEmail(
                              ticket.owner_id
                            )}
                          </div>
                        </div>

                        <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950 p-4">
                          <div className="flex items-center gap-2 text-neutral-500 text-sm">
                            <Boxes className="w-4 h-4" />
                            SKU Count
                          </div>

                          <div className="mt-2 text-lg font-semibold">
                            {ticket?.skus?.length ||
                              0}
                          </div>
                        </div>
                      </div>

                      {/* Customer */}
                      <div className="rounded-3xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950 p-6">
                        <div className="flex items-center gap-2 mb-5">
                          <User2 className="w-5 h-5 text-blue-500" />

                          <h3 className="text-xl font-semibold">
                            Customer Details
                          </h3>
                        </div>

                        <div className="grid md:grid-cols-2 gap-6">
                          <div>
                            <div className="text-neutral-500 text-sm mb-1">
                              Customer Name
                            </div>

                            <div className="font-medium">
                              {ticket.customer_name ||
                                "-"}
                            </div>
                          </div>

                          <div>
                            <div className="flex items-center gap-2 text-neutral-500 text-sm mb-1">
                              <Phone className="w-4 h-4" />
                              Phone
                            </div>

                            <div className="font-medium">
                              {ticket.customer_phone ||
                                "-"}
                            </div>
                          </div>

                          <div className="md:col-span-2">
                            <div className="flex items-center gap-2 text-neutral-500 text-sm mb-1">
                              <MapPin className="w-4 h-4" />
                              Address
                            </div>

                            <div className="font-medium leading-relaxed">
                              {ticket.customer_address ||
                                "-"}
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* SKU Table */}
                      <div className="rounded-3xl border border-neutral-200 dark:border-neutral-800 overflow-hidden">
                        <div className="px-6 py-5 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between bg-neutral-50 dark:bg-neutral-950">
                          <h3 className="text-xl font-semibold">
                            SKU Details
                          </h3>

                          <div className="text-sm text-neutral-500">
                            {ticket?.skus?.length ||
                              0}{" "}
                            SKU(s)
                          </div>
                        </div>

                        <div className="overflow-x-auto">
                          <table className="w-full min-w-[750px]">
                            <thead className="bg-neutral-100 dark:bg-neutral-900">
                              <tr className="border-b border-neutral-200 dark:border-neutral-800">
                                <th className="text-left px-6 py-4 text-sm font-medium text-neutral-500">
                                  SKU
                                </th>

                                <th className="text-left px-6 py-4 text-sm font-medium text-neutral-500">
                                  Qty
                                </th>

                                <th className="text-left px-6 py-4 text-sm font-medium text-neutral-500">
                                  Sent Qty
                                </th>

                                <th className="text-left px-6 py-4 text-sm font-medium text-neutral-500">
                                  Completion Qty
                                </th>

                                <th className="text-left px-6 py-4 text-sm font-medium text-neutral-500">
                                  Bin
                                </th>
                              </tr>
                            </thead>

                            <tbody>
                              {ticket?.skus?.map(
                                (
                                  sku: any,
                                  index: number
                                ) => (
                                  <tr
                                    key={index}
                                    className="border-b border-neutral-200 dark:border-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-900/70 transition-all"
                                  >
                                    <td className="px-6 py-5 font-medium">
                                      {sku.sku_name ||
                                        `SKU #${sku.sku_id}`}
                                    </td>

                                    <td className="px-6 py-5 text-neutral-600 dark:text-neutral-300">
                                      {sku.qty}{" "}
                                      {sku.uom}
                                    </td>

                                    <td className="px-6 py-5 text-neutral-600 dark:text-neutral-300">
                                      {sku.sent_qty}
                                    </td>

                                    <td className="px-6 py-5 text-neutral-600 dark:text-neutral-300">
                                      {sku.completion_qty}
                                    </td>

                                    <td className="px-6 py-5">
                                      <span className="px-3 py-1 rounded-full bg-neutral-200 dark:bg-neutral-800 text-xs border border-neutral-300 dark:border-neutral-700">
                                        {sku.bin ||
                                          "N/A"}
                                      </span>
                                    </td>
                                  </tr>
                                )
                              )}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              }
            )}
          </div>
        )}
      </div>
    </div>
  );
}