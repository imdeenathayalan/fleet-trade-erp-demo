import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/context/auth-context";
import { getSupabase } from "@/lib/supabase/browser";
import { Panel, PanelHeader, StatMetric } from "@/components/ui/card";
import { Badge, statusTone } from "@/components/ui/badge";
import { FleetActions } from "@/components/fleet/fleet-actions";
import { formatCurrency, formatDate, formatNumber } from "@/lib/utils";

export default function FleetPage() {
  const { ctx } = useAuth();
  const [data, setData] = useState<{
    vehicles: { id: string; registration_number: string; vehicle_type: string; current_odometer: number; availability_status: string }[];
    documents: { id: string; document_type: string; document_number: string | null; expiry_date: string; vehicles: { registration_number: string } | null }[];
    fuelEntries: { id: string; fuel_date: string; liters: number; total_amount: number; station_name: string | null; vehicles: { registration_number: string } | null }[];
    maintenanceRecords: { id: string; service_date: string; service_type: string; cost: number; status: string; vehicles: { registration_number: string } | null }[];
  } | null>(null);

  const load = useCallback(async () => {
    if (!ctx) return;
    const supabase = getSupabase();
    const orgId = ctx.organizationId;
    const [vRes, dRes, fRes, mRes] = await Promise.all([
      supabase.from("vehicles").select("id, registration_number, vehicle_type, current_odometer, availability_status").eq("organization_id", orgId).order("registration_number"),
      supabase.from("vehicle_documents").select("id, vehicle_id, document_type, document_number, expiry_date").eq("organization_id", orgId).order("expiry_date").limit(50),
      supabase.from("fuel_entries").select("id, vehicle_id, fuel_date, liters, total_amount, station_name").eq("organization_id", orgId).order("fuel_date", { ascending: false }).limit(50),
      supabase.from("maintenance_records").select("id, vehicle_id, service_date, service_type, cost, status").eq("organization_id", orgId).order("service_date", { ascending: false }).limit(50),
    ]);
    const vehMap = new Map((vRes.data ?? []).map((v) => [v.id, { registration_number: v.registration_number }]));
    setData({
      vehicles: vRes.data ?? [],
      documents: (dRes.data ?? []).map((d) => ({ ...d, vehicles: vehMap.get(d.vehicle_id) ?? null })) as never,
      fuelEntries: (fRes.data ?? []).map((f) => ({ ...f, vehicles: vehMap.get(f.vehicle_id) ?? null })) as never,
      maintenanceRecords: (mRes.data ?? []).map((m) => ({ ...m, vehicles: vehMap.get(m.vehicle_id) ?? null })) as never,
    });
  }, [ctx]);

  useEffect(() => {
    void load();
  }, [load]);

  const availableCount = (data?.vehicles ?? []).filter((v) => v.availability_status === "available").length;
  const onTripCount = (data?.vehicles ?? []).filter((v) => v.availability_status === "on_trip").length;
  const totalFuelSpend = (data?.fuelEntries ?? []).reduce((s, f) => s + Number(f.total_amount ?? 0), 0);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-lg font-semibold text-ink md:text-2xl">Fleet Management</h1>
        <p className="text-xs text-muted md:text-sm">
          Vehicles, compliance documents, fuel logs, odometer, and maintenance
        </p>
      </div>

      {!data ? (
        <div className="h-64 animate-pulse rounded-md border border-border bg-surface" />
      ) : (
        <>
          <FleetActions vehicles={data.vehicles} onChanged={() => void load()} />

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatMetric label="Total Vehicles" value={data.vehicles.length} />
            <StatMetric label="Available" value={availableCount} />
            <StatMetric label="On Trip" value={onTripCount} />
            <StatMetric label="Recent Fuel Spend" value={formatCurrency(totalFuelSpend, ctx?.currencyCode)} />
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Panel>
              <PanelHeader title="Vehicles" description="Availability & odometer status" />
              <div className="divide-y divide-border">
                {data.vehicles.length === 0 ? (
                  <div className="p-6 text-center text-xs text-muted">No vehicles registered.</div>
                ) : (
                  data.vehicles.map((v) => (
                    <div key={v.id} className="flex items-center justify-between px-4 py-2.5 text-xs md:px-5 md:py-3 md:text-sm">
                      <div>
                        <div className="font-mono font-semibold text-ink">{v.registration_number}</div>
                        <div className="text-muted">
                          {v.vehicle_type} · {formatNumber(v.current_odometer, 0)} km
                        </div>
                      </div>
                      <Badge tone={statusTone(v.availability_status)}>{v.availability_status}</Badge>
                    </div>
                  ))
                )}
              </div>
            </Panel>

            <Panel>
              <PanelHeader title="Vehicle Reminders &amp; Compliance" description="Insurance, road tax, permits, fitness, and PUC" />
              <div className="divide-y divide-border">
                {data.documents.length === 0 ? (
                  <div className="p-6 text-center text-xs text-muted">No vehicle reminders or documents recorded.</div>
                ) : (
                  data.documents.map((doc) => {
                    const daysLeft = Math.ceil(
                      (new Date(doc.expiry_date).getTime() - Date.now()) / (1000 * 60 * 60 * 24)
                    );
                    const typeLabels: Record<string, string> = {
                      insurance: "Insurance",
                      registration: "Road Tax / RC",
                      permit: "Permit",
                      fitness: "Fitness (FC)",
                      pollution: "Pollution (PUC)",
                      other: "Tax / Reminder",
                    };
                    return (
                      <div key={doc.id} className="flex items-center justify-between px-4 py-2.5 text-xs md:px-5 md:py-3 md:text-sm">
                        <div>
                          <div className="font-medium text-ink">
                            {doc.vehicles?.registration_number ?? "Vehicle"} · {typeLabels[doc.document_type] ?? doc.document_type}
                          </div>
                          <div className="text-muted">{doc.document_number ?? "—"}</div>
                        </div>
                        <div className="flex items-center gap-2">
                          {daysLeft < 0 ? (
                            <Badge tone="danger">Expired</Badge>
                          ) : daysLeft <= 30 ? (
                            <Badge tone="warning">Due in {daysLeft}d</Badge>
                          ) : null}
                          <span className="tabular-nums text-ink">{formatDate(doc.expiry_date)}</span>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </Panel>

            <Panel>
              <PanelHeader title="Fuel Entries" />
              <div className="divide-y divide-border">
                {data.fuelEntries.length === 0 ? (
                  <div className="p-6 text-center text-xs text-muted">No fuel entries recorded.</div>
                ) : (
                  data.fuelEntries.slice(0, 10).map((f) => (
                    <div key={f.id} className="flex items-center justify-between px-4 py-2.5 text-xs md:px-5 md:py-3 md:text-sm">
                      <div>
                        <div className="font-medium text-ink">
                          {f.vehicles?.registration_number ?? "Vehicle"} · {formatNumber(f.liters, 1)} L
                        </div>
                        <div className="text-muted">
                          {formatDate(f.fuel_date)} {f.station_name ? `· ${f.station_name}` : ""}
                        </div>
                      </div>
                      <span className="font-medium tabular-nums">
                        {formatCurrency(f.total_amount, ctx?.currencyCode)}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </Panel>

            <Panel>
              <PanelHeader title="Maintenance & Repairs" />
              <div className="divide-y divide-border">
                {data.maintenanceRecords.length === 0 ? (
                  <div className="p-6 text-center text-xs text-muted">No maintenance records.</div>
                ) : (
                  data.maintenanceRecords.slice(0, 10).map((m) => (
                    <div key={m.id} className="flex items-center justify-between px-4 py-2.5 text-xs md:px-5 md:py-3 md:text-sm">
                      <div>
                        <div className="font-medium text-ink">
                          {m.vehicles?.registration_number ?? "Vehicle"} · {m.service_type}
                        </div>
                        <div className="text-muted">{formatDate(m.service_date)}</div>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge tone={statusTone(m.status)}>{m.status}</Badge>
                        <span className="font-medium tabular-nums">
                          {formatCurrency(m.cost, ctx?.currencyCode)}
                        </span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </Panel>
          </div>
        </>
      )}
    </div>
  );
}
