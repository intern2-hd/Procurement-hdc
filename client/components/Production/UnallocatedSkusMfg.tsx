"use client";

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";

import { ManufacturingPlanService } from "@/middleware/services/mfg_plan/mfg_plan_services";

import {
  Search,
  RefreshCcw,
  Package,
  Layers3,
  Boxes,
  ChevronRight,
  Link2,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import { Badge } from "@/components/ui/badge";

import { toast } from "sonner";

type Props = {
  skus: any[];
  onRefresh: () => void;
  isRefetching: boolean;
};

export default function UnallocatedSkumfg({
  skus,
  onRefresh,
  isRefetching,
}: Props) {

  const [search, setSearch] = useState("");

  const [selectedPlanId, setSelectedPlanId] = useState("");

  const [selectedRows, setSelectedRows] = useState<number[]>([]);

  const [createNewPlan, setCreateNewPlan] = useState(false);

  const [newPlanName, setNewPlanName] = useState("");

  const [isSubmitting, setIsSubmitting] = useState(false);

  // 📡 OPEN MFG PLANS
  const { data: openPlans = [] } = useQuery({
    queryKey: ["open-mfg-plans"],
    queryFn: () =>
      ManufacturingPlanService
        .listOpenPlans()
        .then((res: any) =>
          res.filter((p: any) => p.status !== "Closed")
        ),
  });

  // 🔎 SEARCH FILTER
  const filteredSkus = useMemo(() => {

    if (!search) return skus;

    return skus.filter((item: any) => {

      const value = search.toLowerCase();

      return (
        item?.sku_code?.toLowerCase().includes(value) ||
        item?.product_name?.toLowerCase().includes(value) ||
        item?.project_name?.toLowerCase().includes(value)
      );
    });

  }, [search, skus]);



  // ✅ SELECTED SKU ITEMS
  const selectedSkuItems = filteredSkus.filter((item: any) =>
    selectedRows.includes(item.ticket_sku_id)
  );



  // 📊 STATS
  const totalSkus = filteredSkus.length;

  const totalQty = filteredSkus.reduce(
    (acc: number, item: any) => acc + (item.qty || 0),
    0
  );



  // 🔗 HANDLE LINK / CREATE PLAN
 const handleLinkToPlan = async () => {

  if (selectedRows.length === 0) {
    return toast.error("Please select SKUs");
  }

  if (!createNewPlan && !selectedPlanId) {
    return toast.error("Please select manufacturing plan");
  }

  if (createNewPlan && !newPlanName) {
    return toast.error("Please enter new plan name");
  }

  setIsSubmitting(true);

  try {

    const payload = {
      plan_name: newPlanName,

      plan_month: new Date().getMonth() + 1,

      plan_year: new Date().getFullYear(),

      items: selectedSkuItems.map((i: any) => ({
        sku_id: i.sku_id,
        qty: i.qty,
        ticket_id: i.ticket_id,
        remark: `Linked from Ticket #${i.ticket_id}`,
      })),
    };

    // CREATE NEW PLAN
    if (createNewPlan) {

      await ManufacturingPlanService.createPlan(payload);

      toast.success("New Manufacturing Plan Created");

    } else {

      // UPDATE EXISTING PLAN
      await ManufacturingPlanService.updatePlanItems(
        Number(selectedPlanId),
        payload
      );

      toast.success("SKUs linked successfully");
    }

    // RESET
    setSelectedRows([]);

    setSelectedPlanId("");

    setNewPlanName("");

    onRefresh();

  } catch (e) {

    console.error(e);

    toast.error("Failed to process allocation");

  } finally {

    setIsSubmitting(false);
  }
};



  return (
    <div className="min-h-screen bg-background text-foreground">

      {/* 🔷 HERO */}
      <div className="relative overflow-hidden rounded-b-[3rem] border-b border-border bg-gradient-to-br from-indigo-950 via-slate-900 to-black px-6 py-10 md:px-10">

        <div className="absolute left-0 top-0 h-72 w-72 rounded-full bg-indigo-500/20 blur-[120px]" />

        <div className="absolute right-0 bottom-0 h-96 w-96 rounded-full bg-fuchsia-500/10 blur-[150px]" />

        <div className="relative z-10 mx-auto max-w-[1600px]">

          {/* HEADER */}
          <div className="flex flex-col gap-6 xl:flex-row xl:items-center xl:justify-between">

            {/* LEFT */}
            <div>

              <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-4 py-2 text-xs font-bold uppercase tracking-[0.25em] text-indigo-200">
                <Layers3 size={14} />
                Production Allocation Dashboard
              </div>

              <h1 className="text-4xl font-black uppercase italic tracking-tight text-white md:text-6xl">
                Unallocated SKUs
              </h1>

              <p className="mt-4 max-w-2xl text-sm font-medium leading-7 text-slate-300">
                Track production SKUs pending manufacturing allocation and sync them directly into plans.
              </p>
            </div>


            {/* RIGHT */}
            <div className="flex flex-col gap-4 xl:items-end">

              <Button
                onClick={onRefresh}
                disabled={isRefetching}
                className="h-14 rounded-2xl bg-white px-8 text-sm font-black text-slate-900 hover:bg-slate-100"
              >
                <RefreshCcw
                  className={`mr-2 h-5 w-5 ${
                    isRefetching ? "animate-spin" : ""
                  }`}
                />

                {isRefetching ? "Refreshing..." : "Refresh"}
              </Button>
            </div>
          </div>


          {/* SEARCH */}
          <div className="mt-10 max-w-xl">

            <div className="relative">

              <Search className="absolute left-4 top-4 h-4 w-4 text-slate-400" />

              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search SKU / Product / Ticket..."
                className="h-14 rounded-2xl border-white/10 bg-white/10 pl-12 text-white placeholder:text-slate-400 backdrop-blur-xl"
              />

            </div>
          </div>


          {/* SELECTION PANEL */}
          <div className="mt-6 rounded-[2rem] border border-white/10 bg-white/5 p-5 backdrop-blur-xl">

            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">

              {/* LEFT */}
              <div>

                <p className="text-xs font-black uppercase tracking-[0.3em] text-indigo-300">
                  Selected Allocation
                </p>

                <h3 className="mt-2 text-3xl font-black text-white">
                  {selectedRows.length} SKU Selected
                </h3>

                <p className="mt-1 text-sm text-slate-300">
                  Link selected SKUs into existing plan or create new manufacturing plan.
                </p>
              </div>


              {/* RIGHT */}
              <div className="flex flex-col gap-3 md:flex-row">

                {/* TOGGLE */}
                <Button
                  variant={createNewPlan ? "default" : "secondary"}
                  onClick={() => setCreateNewPlan(!createNewPlan)}
                  className="h-14 rounded-2xl"
                >
                  {createNewPlan
                    ? "Using New Plan"
                    : "Create New Plan"}
                </Button>


                {/* NEW PLAN */}
                {createNewPlan ? (

                  <Input
                    value={newPlanName}
                    onChange={(e) =>
                      setNewPlanName(e.target.value)
                    }
                    placeholder="Enter New Plan Name"
                    className="h-14 min-w-[260px] rounded-2xl border-white/10 bg-white/10 text-white"
                  />

                ) : (

                  <Select
                    value={selectedPlanId}
                    onValueChange={setSelectedPlanId}
                  >
                    <SelectTrigger className="h-14 min-w-[300px] rounded-2xl border-white/10 bg-white/10 text-white">
                      <SelectValue placeholder="Select Existing MFG Plan" />
                    </SelectTrigger>

                    <SelectContent>

                      {openPlans.map((plan: any) => (

                        <SelectItem
                          key={plan.id}
                          value={String(plan.id)}
                        >
                          {plan.plan_name}
                        </SelectItem>

                      ))}

                    </SelectContent>
                  </Select>
                )}


                {/* SUBMIT */}
               <Button
  onClick={handleLinkToPlan}
  disabled={
    selectedRows.length === 0 ||
    isSubmitting
  }
  className="h-14 rounded-2xl bg-indigo-600 px-8 font-black hover:bg-indigo-500 disabled:opacity-60"
>
  {isSubmitting ? (
    <>
      <RefreshCcw className="mr-2 h-5 w-5 animate-spin" />
      Syncing...
    </>
  ) : (
    <>
      <Link2 className="mr-2 h-5 w-5" />
      Sync Selected
    </>
  )}
</Button>
              </div>
            </div>
          </div>
        </div>
      </div>



      {/* 📦 CONTENT */}
      <div className="mx-auto -mt-10 max-w-[1600px] px-6 pb-20">

        {/* STATS */}
        <div className="grid grid-cols-1 gap-6 md:grid-cols-3">

          {/* TOTAL SKUS */}
          <div className="rounded-[2rem] border border-border bg-card p-6 shadow-2xl">

            <div className="flex items-center justify-between">

              <div>

                <p className="text-xs font-black uppercase tracking-widest text-muted-foreground">
                  Pending SKUs
                </p>

                <h2 className="mt-3 text-5xl font-black">
                  {totalSkus}
                </h2>

              </div>

              <div className="flex h-20 w-20 items-center justify-center rounded-3xl bg-indigo-500/10">
                <Package className="h-10 w-10 text-indigo-500" />
              </div>
            </div>
          </div>


          {/* TOTAL QTY */}
          <div className="rounded-[2rem] border border-border bg-card p-6 shadow-2xl">

            <div className="flex items-center justify-between">

              <div>

                <p className="text-xs font-black uppercase tracking-widest text-muted-foreground">
                  Total Quantity
                </p>

                <h2 className="mt-3 text-5xl font-black">
                  {totalQty}
                </h2>

              </div>

              <div className="flex h-20 w-20 items-center justify-center rounded-3xl bg-emerald-500/10">
                <Boxes className="h-10 w-10 text-emerald-500" />
              </div>
            </div>
          </div>


          {/* OPEN PLANS */}
          <div className="rounded-[2rem] border border-border bg-card p-6 shadow-2xl">

            <div className="flex items-center justify-between">

              <div>

                <p className="text-xs font-black uppercase tracking-widest text-muted-foreground">
                  Open MFG Plans
                </p>

                <h2 className="mt-3 text-5xl font-black">
                  {openPlans.length}
                </h2>

              </div>

              <div className="flex h-20 w-20 items-center justify-center rounded-3xl bg-fuchsia-500/10">
                <Layers3 className="h-10 w-10 text-fuchsia-500" />
              </div>
            </div>
          </div>
        </div>



        {/* TABLE */}
        <div className="mt-8 overflow-hidden rounded-[2rem] border border-border bg-card shadow-2xl">

          {/* HEADER */}
          <div className="flex items-center justify-between border-b border-border px-8 py-6">

            <div>

              <h2 className="text-2xl font-black">
                Pending Allocation Queue
              </h2>

              <p className="mt-1 text-sm text-muted-foreground">
                SKUs waiting for manufacturing linkage
              </p>

            </div>

            <Badge
              className="rounded-full px-4 py-2 text-sm"
              variant="secondary"
            >
              {filteredSkus.length} Records
            </Badge>

          </div>



          {/* TABLE */}
          <div className="overflow-x-auto">

            <table className="w-full">

              <thead className="bg-muted/50">

                <tr>

                  {/* SELECT */}
                  <th className="px-6 py-5">

                    <input
                      type="checkbox"

                      checked={
                        filteredSkus.length > 0 &&
                        selectedRows.length === filteredSkus.length
                      }

                      onChange={(e) => {

                        if (e.target.checked) {

                          setSelectedRows(
                            filteredSkus.map(
                              (item: any) => item.ticket_sku_id
                            )
                          );

                        } else {

                          setSelectedRows([]);
                        }
                      }}

                      className="h-5 w-5 rounded"
                    />
                  </th>

                  <th className="px-6 py-5 text-left text-xs font-black uppercase tracking-widest text-muted-foreground">
                    Ticket
                  </th>

                  <th className="px-6 py-5 text-left text-xs font-black uppercase tracking-widest text-muted-foreground">
                    SKU
                  </th>

                  <th className="px-6 py-5 text-left text-xs font-black uppercase tracking-widest text-muted-foreground">
                    Product
                  </th>

                  <th className="px-6 py-5 text-left text-xs font-black uppercase tracking-widest text-muted-foreground">
                    Qty
                  </th>

                  <th className="px-6 py-5 text-left text-xs font-black uppercase tracking-widest text-muted-foreground">
                    Status
                  </th>

                </tr>
              </thead>



              <tbody>

                {filteredSkus.map((item: any) => (

                  <tr
                    key={item.ticket_sku_id}
                    className="border-t border-border transition-all hover:bg-muted/40"
                  >

                    {/* CHECKBOX */}
                    <td className="px-6 py-5">

                      <input
                        type="checkbox"

                        checked={selectedRows.includes(item.ticket_sku_id)}

                        onChange={(e) => {

                          if (e.target.checked) {

                            setSelectedRows((prev) => [
                              ...prev,
                              item.ticket_sku_id,
                            ]);

                          } else {

                            setSelectedRows((prev) =>
                              prev.filter(
                                (id) => id !== item.ticket_sku_id
                              )
                            );
                          }
                        }}

                        className="h-5 w-5 rounded"
                      />
                    </td>


                    {/* TICKET */}
                    <td className="px-6 py-5">

                      <div>

                        <p className="font-black">
                          #{item.ticket_id}
                        </p>

                        <p className="mt-1 text-sm text-muted-foreground">
                          {item.project_name}
                        </p>

                      </div>
                    </td>


                    {/* SKU */}
                    <td className="px-6 py-5">

                      <div className="font-mono text-sm font-black text-indigo-500">
                        {item.sku_code}
                      </div>

                    </td>


                    {/* PRODUCT */}
                    <td className="px-6 py-5">

                      <div className="flex items-center gap-4">

                        <img
                          src={
                            item.image_url ||
                            "/placeholder.png"
                          }
                          className="h-16 w-16 rounded-2xl border object-cover"
                        />

                        <div>

                          <p className="font-bold">
                            {item.product_name}
                          </p>

                          <p className="mt-1 line-clamp-1 text-xs text-muted-foreground">
                            {item.description}
                          </p>

                        </div>
                      </div>
                    </td>


                    {/* QTY */}
                    <td className="px-6 py-5">

                      <div className="inline-flex items-center gap-2 rounded-2xl bg-muted px-4 py-2 font-black">

                        <ChevronRight className="h-4 w-4 text-muted-foreground" />

                        {item.qty}

                      </div>
                    </td>


                    {/* STATUS */}
                    <td className="px-6 py-5">

                      <Badge className="rounded-full bg-amber-500/15 px-4 py-2 text-amber-500 hover:bg-amber-500/15">
                        Pending Allocation
                      </Badge>

                    </td>

                  </tr>
                ))}

              </tbody>
            </table>
          </div>



          {/* EMPTY */}
          {filteredSkus.length === 0 && (

            <div className="flex flex-col items-center justify-center px-6 py-24 text-center">

              <Package className="mb-6 h-16 w-16 text-muted-foreground/30" />

              <h3 className="text-2xl font-black">
                No Pending SKUs
              </h3>

              <p className="mt-3 max-w-md text-sm text-muted-foreground">
                All production SKUs are already linked with manufacturing plans.
              </p>

            </div>
          )}
        </div>
      </div>
    </div>
  );
}