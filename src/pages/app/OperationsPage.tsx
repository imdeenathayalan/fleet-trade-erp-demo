import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "@/context/auth-context";
import { getSupabase } from "@/lib/supabase/browser";
import { TripsBoard, type TripRow } from "@/components/operations/trips-board";
import { NewTripButton, useNewTripModal } from "@/components/operations/new-trip-modal";
import { EmptyState, ErrorRetry, PageSkeleton } from "@/components/ui/page-states";
import { Button } from "@/components/ui/button";

const PAGE_SIZE = 25;

export default function OperationsPage() {
  const { ctx } = useAuth();
  const { onTripCreatedVersion, openNewTripModal } = useNewTripModal();
  const [trips, setTrips] = useState<TripRow[] | null>(null);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState("");
  const [error, setError] = useState<string | null>(null);

  const loadTrips = useCallback(async () => {
    if (!ctx) return;
    setError(null);
    const supabase = getSupabase();
    const orgId = ctx.organizationId;
    const from = page * PAGE_SIZE;
    const to = from + PAGE_SIZE - 1;

    let tripsQuery = supabase
      .from("trips")
      .select(
        "id, trip_number, trip_date, quantity, purchase_amount_est, sales_amount_est, operational_status, delivery_status, billing_status, payment_status, customer_id, supplier_id, material_id, unit_id, vehicle_id, driver_id",
        { count: "exact" },
      )
      .eq("organization_id", orgId)
      .order("trip_date", { ascending: false })
      .order("created_at", { ascending: false })
      .range(from, to);

    const q = search.trim();
    if (q) {
      tripsQuery = tripsQuery.ilike("trip_number", `%${q}%`);
    }

    const [tripsRes, custRes, supRes, matRes, unitRes, vehRes, empRes] = await Promise.all([
      tripsQuery,
      supabase.from("customers").select("id, name").eq("organization_id", orgId),
      supabase.from("suppliers").select("id, name").eq("organization_id", orgId),
      supabase.from("materials").select("id, name").eq("organization_id", orgId),
      supabase.from("units").select("id, code").eq("organization_id", orgId),
      supabase.from("vehicles").select("id, registration_number").eq("organization_id", orgId),
      supabase.from("employees").select("id, full_name").eq("organization_id", orgId),
    ]);

    if (tripsRes.error) {
      setError(tripsRes.error.message);
      setTrips([]);
      return;
    }

    const custMap = new Map((custRes.data ?? []).map((c) => [c.id, { name: c.name }]));
    const supMap = new Map((supRes.data ?? []).map((s) => [s.id, { name: s.name }]));
    const matMap = new Map((matRes.data ?? []).map((m) => [m.id, { name: m.name }]));
    const unitMap = new Map((unitRes.data ?? []).map((u) => [u.id, { code: u.code }]));
    const vehMap = new Map((vehRes.data ?? []).map((v) => [v.id, { registration_number: v.registration_number }]));
    const empMap = new Map((empRes.data ?? []).map((e) => [e.id, { full_name: e.full_name }]));

    const mapped = (tripsRes.data ?? []).map((t) => ({
      ...t,
      customers: custMap.get(t.customer_id) ?? null,
      suppliers: supMap.get(t.supplier_id) ?? null,
      materials: matMap.get(t.material_id) ?? null,
      units: unitMap.get(t.unit_id) ?? null,
      vehicles: t.vehicle_id ? vehMap.get(t.vehicle_id) ?? null : null,
      employees: t.driver_id ? empMap.get(t.driver_id) ?? null : null,
    }));

    setTotalCount(tripsRes.count ?? mapped.length);
    setTrips(mapped as unknown as TripRow[]);
  }, [ctx, page, search]);

  useEffect(() => {
    void loadTrips();
  }, [loadTrips, onTripCreatedVersion]);

  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-ink sm:text-xl md:text-2xl">Trips</h1>
          <p className="text-xs text-muted sm:text-sm">Manage dispatches, deliveries, and billing status</p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            to="/operations/orders"
            className="inline-flex min-h-[44px] items-center rounded-md border border-border bg-surface px-3.5 text-sm font-medium text-ink hover:bg-canvas sm:min-h-[38px] sm:text-xs"
          >
            Orders
          </Link>
          <NewTripButton />
        </div>
      </div>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <input
          type="search"
          value={search}
          onChange={(e) => {
            setPage(0);
            setSearch(e.target.value);
          }}
          placeholder="Search trip number (e.g. TRP-)..."
          className="h-11 w-full rounded-md border border-border bg-surface px-3 text-base text-ink focus:border-blue-700 focus:outline-none sm:h-10 sm:w-72 sm:text-sm"
        />
        <span className="text-xs text-muted tabular-nums">
          {totalCount} trip{totalCount === 1 ? "" : "s"} · Page {page + 1} of {totalPages}
        </span>
      </div>

      {error && <ErrorRetry message={error} onRetry={() => void loadTrips()} />}

      {trips === null ? (
        <PageSkeleton />
      ) : trips.length === 0 && !error ? (
        <EmptyState
          title="No trips found"
          description={search ? "Try clearing your search filter." : "Create your first trip to get started."}
          actionLabel="+ New Trip"
          onAction={openNewTripModal}
        />
      ) : (
        <>
          <TripsBoard
            trips={trips}
            currencyCode={ctx?.currencyCode ?? "INR"}
            onChanged={() => void loadTrips()}
          />
          {totalPages > 1 && (
            <div className="flex items-center justify-between pt-2">
              <Button
                size="sm"
                variant="secondary"
                disabled={page === 0}
                onClick={() => setPage((p) => Math.max(0, p - 1))}
              >
                Previous
              </Button>
              <span className="text-xs text-muted tabular-nums">
                Page {page + 1} / {totalPages}
              </span>
              <Button
                size="sm"
                variant="secondary"
                disabled={page + 1 >= totalPages}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
