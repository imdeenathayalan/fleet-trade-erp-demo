import { useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { SearchIcon } from "@/components/icons/inaivo-icons";
import { DataTable } from "@/components/ui/data-table";
import { Badge, formatStatusLabel, statusTone } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FilterChipScroller, LabelTabGroup } from "@/components/motion/table-tab-motions";
import { BottomSheet, KebabMenu } from "@/components/motion/menu-motions";
import { useAuth } from "@/context/auth-context";
import { getSupabase } from "@/lib/supabase/browser";
import { formatCurrency, formatDate } from "@/lib/utils";
import { getTodayKolkataDate } from "@/lib/dal/context";

export interface TripRow {
  id: string;
  trip_number: string;
  trip_date: string;
  quantity: number;
  purchase_amount_est: number;
  sales_amount_est: number;
  operational_status: string;
  delivery_status: string;
  billing_status: string;
  payment_status: string;
  customers: { name: string } | null;
  suppliers: { name: string } | null;
  materials: { name: string } | null;
  units: { code: string } | null;
  vehicles: { registration_number: string } | null;
  employees: { full_name: string } | null;
}

export function TripsBoard({
  trips,
  currencyCode,
  onChanged,
}: {
  trips: TripRow[];
  currencyCode: string;
  onChanged?: () => void;
}) {
  const { ctx } = useAuth();
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [datePreset, setDatePreset] = useState<"all" | "today" | "yesterday" | "month">("all");
  const [search, setSearch] = useState("");
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);

  const [verifyTarget, setVerifyTarget] = useState<TripRow | null>(null);
  const [deliveredQty, setDeliveredQty] = useState("");
  const [slipNo, setSlipNo] = useState("");
  const [cancelTarget, setCancelTarget] = useState<TripRow | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const today = getTodayKolkataDate();
  const yesterday = new Date(Date.now() - 86400_000).toISOString().slice(0, 10);
  const monthStart = `${today.slice(0, 7)}-01`;

  const filtered = trips.filter((t) => {
    if (statusFilter !== "all" && t.operational_status !== statusFilter) return false;
    if (datePreset === "today" && t.trip_date !== today) return false;
    if (datePreset === "yesterday" && t.trip_date !== yesterday) return false;
    if (datePreset === "month" && t.trip_date < monthStart) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      const hay = [
        t.trip_number,
        t.customers?.name,
        t.suppliers?.name,
        t.materials?.name,
        t.vehicles?.registration_number,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const activeChips = [
    ...(statusFilter === "all" ? [] : [{ id: "status", label: `Status: ${statusFilter}` }]),
    ...(datePreset === "all" ? [] : [{ id: "date", label: `Date: ${datePreset}` }]),
  ];

  const columns: ColumnDef<TripRow, unknown>[] = [
    {
      accessorKey: "trip_number",
      header: "Trip",
      cell: ({ row }) => (
        <div>
          <div className="font-mono text-xs font-semibold text-ink">
            {row.original.trip_number}
          </div>
          <div className="text-[11px] text-muted">{formatDate(row.original.trip_date)}</div>
        </div>
      ),
    },
    {
      id: "parties",
      header: "Customer / Supplier",
      cell: ({ row }) => (
        <div>
          <div className="font-medium text-ink">{row.original.customers?.name ?? "—"}</div>
          <div className="text-[11px] text-muted">From {row.original.suppliers?.name ?? "—"}</div>
        </div>
      ),
    },
    {
      id: "material",
      header: "Material & Qty",
      cell: ({ row }) => (
        <div className="tabular-nums">
          <span>{row.original.materials?.name ?? "—"}</span>
          <div className="text-[11px] text-muted">
            {row.original.quantity} {row.original.units?.code ?? ""}
          </div>
        </div>
      ),
    },
    {
      id: "fleet",
      header: "Vehicle / Driver",
      cell: ({ row }) => (
        <div>
          <div>{row.original.vehicles?.registration_number ?? "Unassigned"}</div>
          <div className="text-[11px] text-muted">
            {row.original.employees?.full_name ?? "—"}
          </div>
        </div>
      ),
    },
    {
      id: "statuses",
      header: "Status",
      cell: ({ row }) => (
        <div className="flex flex-wrap gap-1">
          <Badge tone={statusTone(row.original.operational_status)}>
            {formatStatusLabel(row.original.operational_status)}
          </Badge>
          <Badge tone={statusTone(row.original.delivery_status)}>
            Delivery: {formatStatusLabel(row.original.delivery_status)}
          </Badge>
          <Badge tone={statusTone(row.original.billing_status)}>
            {formatStatusLabel(row.original.billing_status)}
          </Badge>
        </div>
      ),
    },
    {
      id: "value",
      header: "Est. Sales",
      meta: { align: "right" },
      cell: ({ row }) => (
        <span className="font-medium tabular-nums">
          {formatCurrency(row.original.sales_amount_est, currencyCode)}
        </span>
      ),
    },
    {
      id: "actions",
      header: "",
      cell: ({ row }) => {
        const actions = [];
        if (row.original.operational_status !== "cancelled" && row.original.delivery_status !== "verified") {
          actions.push({
            label: "Verify Delivery",
            onClick: () => {
              setActionError(null);
              setVerifyTarget(row.original);
              setDeliveredQty(String(row.original.quantity));
              setSlipNo("");
            },
          });
        }
        if (row.original.operational_status !== "cancelled" && row.original.billing_status === "not_billed") {
          actions.push({
            label: "Cancel Trip",
            danger: true,
            onClick: () => {
              setActionError(null);
              setCancelTarget(row.original);
              setCancelReason("");
            },
          });
        }
        if (actions.length === 0) return null;
        return <KebabMenu actions={actions} />;
      },
    },
  ];

  async function handleVerifySubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!verifyTarget || !ctx) return;
    setActionBusy(true);
    setActionError(null);
    const supabase = getSupabase();

    const { error: delErr } = await supabase.from("deliveries").upsert(
      {
        organization_id: ctx.organizationId,
        trip_id: verifyTarget.id,
        delivered_quantity: Number(deliveredQty),
        weighbridge_slip_no: slipNo || null,
        submitted_by: ctx.userId,
        verification_status: "verified",
        verified_by: ctx.userId,
        verified_at: new Date().toISOString(),
      },
      { onConflict: "trip_id" }
    );

    if (delErr) {
      setActionBusy(false);
      setActionError(delErr.message);
      return;
    }

    const { error: tripErr } = await supabase
      .from("trips")
      .update({
        operational_status: "delivered",
        delivery_status: "verified",
        updated_at: new Date().toISOString(),
      })
      .eq("id", verifyTarget.id)
      .eq("organization_id", ctx.organizationId);

    setActionBusy(false);
    if (tripErr) {
      setActionError(tripErr.message);
      return;
    }
    setVerifyTarget(null);
    onChanged?.();
  }

  async function handleCancelSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!cancelTarget || !cancelReason.trim() || !ctx) return;
    setActionBusy(true);
    setActionError(null);
    const supabase = getSupabase();

    const { error: tripErr } = await supabase
      .from("trips")
      .update({
        operational_status: "cancelled",
        updated_at: new Date().toISOString(),
      })
      .eq("id", cancelTarget.id)
      .eq("organization_id", ctx.organizationId);

    setActionBusy(false);
    if (tripErr) {
      setActionError(tripErr.message);
      return;
    }
    setCancelTarget(null);
    onChanged?.();
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-surface p-2.5">
        <div className="relative min-w-[200px] flex-1">
          <SearchIcon className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search trip #, customer, supplier, material, vehicle..."
            className="h-9 w-full rounded border border-border bg-canvas pl-8 pr-3 text-sm text-ink focus:border-blue-700 focus:bg-surface focus:outline-none"
          />
        </div>
        <div className="flex items-center gap-1">
          {(["all", "today", "yesterday", "month"] as const).map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => setDatePreset(preset)}
              className={`rounded px-2.5 py-1.5 text-xs font-medium capitalize ${
                datePreset === preset
                  ? "bg-blue-700 text-white"
                  : "border border-border bg-surface text-muted hover:text-ink"
              }`}
            >
              {preset === "month" ? "This Month" : preset}
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <LabelTabGroup
          activeId={statusFilter}
          onChange={setStatusFilter}
          tabs={[
            { id: "all", label: "All Trips" },
            { id: "draft", label: "Draft" },
            { id: "assigned", label: "Assigned" },
            { id: "delivered", label: "Delivered" },
            { id: "cancelled", label: "Cancelled" },
          ]}
        />
        <Button variant="secondary" size="sm" onClick={() => setFilterSheetOpen(true)} className="md:hidden">
          Filters
        </Button>
      </div>

      <FilterChipScroller
        chips={activeChips}
        onRemove={(id) => {
          if (id === "status") setStatusFilter("all");
          if (id === "date") setDatePreset("all");
        }}
      />

      <DataTable
        columns={columns}
        data={filtered}
        emptyMessage="No trips match the selected filters."
      />

      <BottomSheet open={filterSheetOpen} onClose={() => setFilterSheetOpen(false)} title="Filter Trips">
        <div className="grid grid-cols-2 gap-2">
          {["all", "draft", "assigned", "in_progress", "delivered", "cancelled"].map((st) => (
            <Button
              key={st}
              variant={statusFilter === st ? "primary" : "secondary"}
              size="sm"
              onClick={() => {
                setStatusFilter(st);
                setFilterSheetOpen(false);
              }}
            >
              {st}
            </Button>
          ))}
        </div>
      </BottomSheet>

      <BottomSheet
        open={Boolean(verifyTarget)}
        onClose={() => setVerifyTarget(null)}
        title={`Verify Delivery — ${verifyTarget?.trip_number ?? ""}`}
      >
        <form onSubmit={handleVerifySubmit} className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-ink">Actual Delivered Quantity *</label>
            <input
              type="number"
              inputMode="decimal"
              step="0.001"
              min="0.001"
              required
              value={deliveredQty}
              onChange={(e) => setDeliveredQty(e.target.value)}
              className="mt-1 h-9 w-full rounded border border-border px-2.5 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-ink">Weighbridge Slip #</label>
            <input
              type="text"
              value={slipNo}
              onChange={(e) => setSlipNo(e.target.value)}
              className="mt-1 h-9 w-full rounded border border-border px-2.5 text-sm"
            />
          </div>
          {actionError && <p className="text-xs text-[#8A2C23]">{actionError}</p>}
          <div className="flex justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => setVerifyTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={actionBusy}>
              {actionBusy ? "Verifying..." : "Confirm Delivery"}
            </Button>
          </div>
        </form>
      </BottomSheet>

      <BottomSheet
        open={Boolean(cancelTarget)}
        onClose={() => setCancelTarget(null)}
        title={`Cancel Trip — ${cancelTarget?.trip_number ?? ""}`}
      >
        <form onSubmit={handleCancelSubmit} className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-ink">Cancellation Reason *</label>
            <input
              type="text"
              required
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="Enter reason for cancelling trip..."
              className="mt-1 h-9 w-full rounded border border-border px-2.5 text-sm"
            />
          </div>
          {actionError && <p className="text-xs text-[#8A2C23]">{actionError}</p>}
          <div className="flex justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => setCancelTarget(null)}>
              Keep Trip
            </Button>
            <Button type="submit" variant="danger" size="sm" disabled={actionBusy}>
              {actionBusy ? "Cancelling..." : "Confirm Cancel"}
            </Button>
          </div>
        </form>
      </BottomSheet>
    </div>
  );
}
