"use client";

import React, { useMemo, useState } from "react";

import {
  AlertTriangle,
  CheckCircle2,
  Clock3,
  FileClock,
  FileText,
  PackageCheck,
  PackageOpen,
  Search,
  ShieldAlert,
  ShoppingCart,
  Truck,
  XCircle,
  ChevronRight,
  Activity,
  TimerReset,
} from "lucide-react";

import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

interface TimelineStage {
  hours: number;
  formatted: string;
  delayed: boolean;
}

interface ParcelItem {
  id: number;
  gate_entry_no: string;
  parcel_name: string;
  vendor_name: string;
  status: string;
  current_stage: string;
  created_at: string;
  sla_breached: boolean;

  timeline: {
    po: TimelineStage;
    grn: TimelineStage;
    qc: TimelineStage;
    pb: TimelineStage;
  };

  total_cycle: TimelineStage;
}

interface DashboardSummary {
  total_entries: number;
  po_pending: number;
  grn_pending: number;
  qc_pending: number;
  pb_pending: number;
  closed: number;
  sla_breached: number;
}

interface DashboardData {
  summary: DashboardSummary;
  rows: ParcelItem[];
}

interface Props {
  data: DashboardData;
}

type FilterType =
  | "all"
  | "gate_entry"
  | "breached"
  | "grn_pending"
  | "qc_pending"
  | "pb_pending"
  | "closed";

export default function GateEntrySLAMonitor({
  data,
}: Props) {

  const [search, setSearch] = useState("");
  const [filter, setFilter] =
    useState<FilterType>("all");

  const summary = data?.summary;
  const parcels = data?.rows || [];

  const filteredParcels = useMemo(() => {

    return parcels.filter((item) => {

      const matchesSearch =
        item.parcel_name
          ?.toLowerCase()
          .includes(search.toLowerCase()) ||
        item.vendor_name
          ?.toLowerCase()
          .includes(search.toLowerCase()) ||
        item.gate_entry_no
          ?.toLowerCase()
          .includes(search.toLowerCase());

      if (!matchesSearch) return false;

      switch (filter) {

        case "gate_entry":
          return item.current_stage === "po_pending";

        case "breached":
          return item.sla_breached;

        case "grn_pending":
          return item.current_stage === "grn_pending";

        case "qc_pending":
          return item.current_stage === "qc_pending";

        case "pb_pending":
          return item.current_stage === "pb_pending";

        case "closed":
          return item.current_stage === "closed";

        default:
          return true;
      }
    });

  }, [parcels, search, filter]);

  const avgLeadTime =
    parcels.length > 0
      ? Math.round(
          parcels.reduce(
            (acc, item) =>
              acc +
              (item.total_cycle?.hours || 0),
            0
          ) / parcels.length
        )
      : 0;

  return (
    <div className="space-y-8">

      {/* HERO */}
      <div className="relative overflow-hidden rounded-[2.5rem] border border-slate-200 bg-gradient-to-br from-slate-950 via-slate-900 to-slate-800 p-8 text-white">

        <div className="absolute top-0 right-0 w-[300px] h-[300px] bg-white/5 rounded-full blur-3xl" />

        <div className="relative z-10 flex flex-col xl:flex-row justify-between gap-8">

          <div>

            <div className="flex items-center gap-3 mb-4">

              <div className="h-14 w-14 rounded-2xl bg-white/10 flex items-center justify-center backdrop-blur">
                <Truck size={28} />
              </div>

              <div>
                <p className="uppercase tracking-[0.3em] text-xs text-slate-400 font-black">
                  Operations Dashboard
                </p>

                <h1 className="text-4xl font-black">
                  Gate Entry SLA Monitor
                </h1>
              </div>
            </div>

            <p className="text-slate-300 max-w-2xl">
              Live tracking of inward parcel movement,
              SLA breaches, GRN processing,
              QC flow, and purchase booking lifecycle.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-4 min-w-[320px]">

            <MiniCard
              label="Total Entries"
              value={summary?.total_entries || 0}
              icon={<PackageOpen size={18} />}
            />

            <MiniCard
              label="SLA Breached"
              value={summary?.sla_breached || 0}
              icon={<ShieldAlert size={18} />}
              danger
            />

            <MiniCard
              label="Closed"
              value={summary?.closed || 0}
              icon={<CheckCircle2 size={18} />}
            />

            <MiniCard
              label="Avg Lead Time"
              value={`${avgLeadTime} hrs`}
              icon={<TimerReset size={18} />}
            />
          </div>
        </div>
      </div>

      {/* SUMMARY */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">

        <DashboardCard
          title="Gate Entry"
          value={summary?.po_pending || 0}
          icon={<Truck size={20} />}
          color="orange"
        />

        <DashboardCard
          title="GRN Pending"
          value={summary?.grn_pending || 0}
          icon={<FileText size={20} />}
          color="purple"
        />

        <DashboardCard
          title="QC Pending"
          value={summary?.qc_pending || 0}
          icon={<PackageCheck size={20} />}
          color="emerald"
        />

        <DashboardCard
          title="PB Pending"
          value={summary?.pb_pending || 0}
          icon={<ShoppingCart size={20} />}
          color="yellow"
        />
      </div>

      {/* SEARCH + FILTER */}
      <div className="bg-white border border-slate-100 rounded-[2rem] p-6 shadow-sm">

        <div className="flex flex-col xl:flex-row gap-5 justify-between">

          <div className="relative w-full xl:w-[380px]">

            <Search
              size={18}
              className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"
            />

            <Input
              placeholder="Search gate entry, vendor, parcel..."
              value={search}
              onChange={(e) =>
                setSearch(e.target.value)
              }
              className="pl-12 h-12 rounded-2xl border-slate-200"
            />
          </div>

          <div className="flex flex-wrap gap-3">

            <FilterButton
              active={filter === "all"}
              label="All"
              onClick={() => setFilter("all")}
            />

            <FilterButton
              active={filter === "gate_entry"}
              label="Gate Entry"
              onClick={() =>
                setFilter("gate_entry")
              }
            />

            <FilterButton
              active={filter === "grn_pending"}
              label="GRN"
              onClick={() =>
                setFilter("grn_pending")
              }
            />

            <FilterButton
              active={filter === "qc_pending"}
              label="QC"
              onClick={() =>
                setFilter("qc_pending")
              }
            />

            <FilterButton
              active={filter === "pb_pending"}
              label="PB"
              onClick={() =>
                setFilter("pb_pending")
              }
            />

            <FilterButton
              active={filter === "closed"}
              label="Closed"
              onClick={() =>
                setFilter("closed")
              }
            />

            <FilterButton
              active={filter === "breached"}
              label="Breached"
              danger
              onClick={() =>
                setFilter("breached")
              }
            />

          </div>
        </div>
      </div>

      {/* LIST */}
      <div className="space-y-5">

        {filteredParcels.length === 0 ? (

          <div className="bg-white border border-dashed border-slate-200 rounded-[2rem] p-20 text-center">

            <XCircle
              size={50}
              className="mx-auto text-slate-300 mb-4"
            />

            <h3 className="text-xl font-black text-slate-700">
              No Parcels Found
            </h3>

          </div>

        ) : (

          filteredParcels.map((item) => (

            <div
              key={item.id}
              className={`group rounded-[2rem] border p-7 transition-all duration-300 shadow-sm hover:shadow-2xl ${
                item.sla_breached
                  ? "bg-red-50/30 border-red-100"
                  : "bg-white border-slate-100"
              }`}
            >

              <div className="flex flex-col xl:flex-row gap-8 justify-between">

                {/* LEFT */}
                <div className="space-y-5 min-w-[340px]">

                  <div className="flex flex-wrap items-center gap-3">

                    <span className="bg-slate-900 text-white px-3 py-1 rounded-xl text-xs font-black">
                      {item.gate_entry_no}
                    </span>

                    <StatusBadge
                      status={item.current_stage}
                    />

                    {item.sla_breached && (
                      <span className="bg-red-500 text-white px-3 py-1 rounded-xl text-xs font-black animate-pulse">
                        SLA BREACHED
                      </span>
                    )}
                  </div>

                  <div>

                    <h2 className="text-2xl font-black text-slate-900 uppercase">
                      {item.parcel_name}
                    </h2>

                    <p className="text-slate-500 mt-2">
                      {item.vendor_name}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 text-xs text-slate-400 font-bold uppercase">

                    <FileClock size={12} />

                    {new Date(
                      item.created_at
                    ).toLocaleString()}
                  </div>
                </div>

                {/* FLOW */}
                <div className="flex-1 overflow-x-auto">

                  <div className="min-w-[850px] flex items-center gap-3">

                    <StageNode
                      label="PO"
                      stage={item.timeline.po}
                    />

                    <ChevronRight className="text-slate-300" />

                    <StageNode
                      label="GRN"
                      stage={item.timeline.grn}
                    />

                    <ChevronRight className="text-slate-300" />

                    <StageNode
                      label="QC"
                      stage={item.timeline.qc}
                    />

                    <ChevronRight className="text-slate-300" />

                    <StageNode
                      label="PB"
                      stage={item.timeline.pb}
                    />

                  </div>
                </div>

                {/* TOTAL */}
                <div className="min-w-[220px]">

                  <div className="bg-slate-950 text-white rounded-[1.8rem] p-6 text-center">

                    <p className="text-xs uppercase tracking-widest text-slate-400 font-bold mb-2">
                      Total Cycle
                    </p>

                    <h2 className="text-4xl font-black">
                      {item.total_cycle?.formatted}
                    </h2>

                    <div className="mt-4 flex items-center justify-center gap-2 text-xs">

                      <Activity size={12} />

                      <span>
                        {item.total_cycle?.hours || 0}
                        hrs total
                      </span>
                    </div>
                  </div>
                </div>

              </div>
            </div>

          ))

        )}
      </div>
    </div>
  );
}

/* -------------------------------- */
/* COMPONENTS */
/* -------------------------------- */

function DashboardCard({
  title,
  value,
  icon,
  color,
}: any) {

  const colors: any = {
    blue: "bg-blue-50 text-blue-600",
    orange: "bg-orange-50 text-orange-600",
    purple: "bg-purple-50 text-purple-600",
    emerald: "bg-emerald-50 text-emerald-600",
    yellow: "bg-yellow-50 text-yellow-600",
    green: "bg-green-50 text-green-600",
    red: "bg-red-50 text-red-600",
    slate: "bg-slate-100 text-slate-700",
  };

  return (
    <div className="bg-white rounded-[2rem] border border-slate-100 p-6 shadow-sm hover:shadow-xl transition-all duration-300">

      <div className="flex justify-between items-start">

        <div
          className={`h-14 w-14 rounded-[1.2rem] flex items-center justify-center ${colors[color]}`}
        >
          {icon}
        </div>

      </div>

      <div className="mt-6">

        <p className="text-[10px] uppercase tracking-widest font-black text-slate-400 mb-2">
          {title}
        </p>

        <h3 className="text-4xl font-black text-slate-900">
          {value}
        </h3>
      </div>
    </div>
  );
}

function MiniCard({
  label,
  value,
  icon,
  danger,
}: any) {

  return (
    <div
      className={`rounded-2xl p-4 border backdrop-blur ${
        danger
          ? "bg-red-500/10 border-red-400/20"
          : "bg-white/5 border-white/10"
      }`}
    >

      <div className="flex justify-between items-center mb-3">

        <div className="text-white/70">
          {icon}
        </div>

      </div>

      <p className="text-xs uppercase text-slate-400 font-bold">
        {label}
      </p>

      <h3 className="text-2xl font-black text-white mt-1">
        {value}
      </h3>
    </div>
  );
}

function StageNode({
  label,
  stage,
}: any) {

  const completed = stage?.hours > 0;

  return (
    <div className="flex flex-col items-center min-w-[130px]">

      <div
        className={`w-20 h-20 rounded-[1.7rem] flex items-center justify-center shadow-sm border ${
          completed
            ? stage.delayed
              ? "bg-red-500 text-white border-red-500"
              : "bg-emerald-500 text-white border-emerald-500"
            : "bg-slate-100 text-slate-300 border-slate-200"
        }`}
      >

        {completed ? (
          <CheckCircle2 size={28} />
        ) : (
          <AlertTriangle size={26} />
        )}
      </div>

      <p className="mt-4 text-xs uppercase tracking-widest font-black text-slate-500">
        {label}
      </p>

      <span className="text-sm font-bold text-slate-400 mt-1">
        {completed
          ? stage.formatted
          : "Pending"}
      </span>
    </div>
  );
}

function FilterButton({
  active,
  label,
  onClick,
  danger,
}: any) {

  return (
    <Button
      variant={active ? "default" : "outline"}
      onClick={onClick}
      className={`rounded-2xl h-11 px-5 font-bold transition-all ${
        active
          ? danger
            ? "bg-red-500 hover:bg-red-600"
            : "bg-slate-900 hover:bg-slate-800"
          : ""
      }`}
    >
      {label}
    </Button>
  );
}

function StatusBadge({
  status,
}: {
  status: string;
}) {

  const colors: any = {
    po_pending:
      "bg-orange-50 text-orange-600",
    grn_pending:
      "bg-purple-50 text-purple-600",
    qc_pending:
      "bg-emerald-50 text-emerald-600",
    pb_pending:
      "bg-yellow-50 text-yellow-700",
    closed:
      "bg-green-500 text-white",
  };

  return (
    <span
      className={`px-3 py-1 rounded-xl text-xs uppercase tracking-widest font-black ${
        colors[status] ||
        "bg-blue-50 text-blue-600"
      }`}
    >
      {status.replaceAll("_", " ")}
    </span>
  );
}