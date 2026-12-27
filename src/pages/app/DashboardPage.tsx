import { useCallback, useEffect, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { useAuth } from "@/context/auth-context";
import { fetchDashboardData } from "@/lib/services/erp-service";
import { formatCurrency, formatDate } from "@/lib/utils";
import { Panel, PanelHeader, StatMetric } from "@/components/ui/card";
import { Badge, statusTone } from "@/components/ui/badge";
import { useNewTripModal } from "@/components/operations/new-trip-modal";
import { FirstRunChecklist } from "@/components/dashboard/first-run-checklist";

export default function DashboardPage() {
  const { ctx } = useAuth();
  const { openNewTripModal, onTripCreatedVersion } = useNewTripModal();
  const [data, setData] = useState<Awaited<ReturnType<typeof fetchDashboardData>> | null>(null);

  const load = useCallback(async () => {
    if (!ctx) return;
    const res = await fetchDashboardData(ctx);
    setData(res);
  }, [ctx]);

  useEffect(() => {
    void load();
  }, [load, onTripCreatedVersion]);

  if (ctx?.roleSlug === "driver") {
    return <Navigate to="/driver" replace />;
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-lg font-semibold text-ink md:text-2xl">Business Overview</h1>
        <p className="text-xs text-muted md:text-sm">
          Live operational, fleet, and financial metrics for {ctx?.organizationName}
        </p>
      </div>

      {!data ? (
        <div className="space-y-4 animate-pulse">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="h-20 rounded-md border border-border bg-surface" />
            ))}
          </div>
          <div className="h-64 rounded-md border border-border bg-surface" />
        </div>
      ) : (
        <>
          <FirstRunChecklist counts={data.setupCounts} />

          <Panel>
            <PanelHeader
              title="Quick Actions"
              description="Jump directly to daily operations, masters, fleet, HR, and accounts"
            />
            <div className="flex flex-wrap gap-2 p-3 md:px-5 md:py-3.5">
              <button
                type="button"
                onClick={openNewTripModal}
                className="inline-flex min-h-[38px] items-center rounded border border-blue-700 bg-blue-700 px-3 text-xs font-semibold text-white hover:bg-[#0B3258] md:text-[13px]"
              >
                + New Trip
              </button>
              <Link
                to="/operations/orders"
                className="inline-flex min-h-[38px] items-center rounded border border-border bg-surface px-3 text-xs font-medium text-ink hover:bg-canvas md:text-[13px]"
              >
                + New Order
              </Link>
              <Link
                to="/settings/masters"
                className="inline-flex min-h-[38px] items-center rounded border border-border bg-surface px-3 text-xs font-medium text-ink hover:bg-canvas md:text-[13px]"
              >
                + Add Material / Quarry / Customer
              </Link>
              <Link
                to="/accounts"
                className="inline-flex min-h-[38px] items-center rounded border border-border bg-surface px-3 text-xs font-medium text-ink hover:bg-canvas md:text-[13px]"
              >
                + Create Invoice
              </Link>
              <Link
                to="/accounts/payments"
                className="inline-flex min-h-[38px] items-center rounded border border-border bg-surface px-3 text-xs font-medium text-ink hover:bg-canvas md:text-[13px]"
              >
                + Record Payment
              </Link>
              <Link
                to="/accounts/expenses"
                className="inline-flex min-h-[38px] items-center rounded border border-border bg-surface px-3 text-xs font-medium text-ink hover:bg-canvas md:text-[13px]"
              >
                + Add Expense
              </Link>
              <Link
                to="/fleet"
                className="inline-flex min-h-[38px] items-center rounded border border-border bg-surface px-3 text-xs font-medium text-ink hover:bg-canvas md:text-[13px]"
              >
                + Vehicle / Reminder
              </Link>
              <Link
                to="/people"
                className="inline-flex min-h-[38px] items-center rounded border border-border bg-surface px-3 text-xs font-medium text-ink hover:bg-canvas md:text-[13px]"
              >
                + Attendance &amp; Leave
              </Link>
            </div>
          </Panel>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:gap-4 xl:grid-cols-6">
            <StatMetric label="Today's Trips" value={data.kpis.todaysTrips} href="/operations" />
            <StatMetric label="Pending Trips" value={data.kpis.pendingTrips} href="/operations" />
            <StatMetric label="Verified Deliveries" value={data.kpis.completedDeliveries} href="/operations" />
            <StatMetric
              label="Pending Confirmations"
              value={data.kpis.pendingDeliveryConfirmations}
              href="/operations"
            />
            <StatMetric label="Vehicles Active" value={data.kpis.activeVehicles} href="/fleet" />
            <StatMetric label="Available Vehicles" value={data.kpis.availableVehicles} href="/fleet" />
          </div>

          {data.canViewAccounts && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:gap-4 xl:grid-cols-6">
              <StatMetric
                label="Total Sales"
                value={formatCurrency(data.kpis.totalSales, ctx?.currencyCode)}
                href="/accounts"
              />
              <StatMetric
                label="Purchase Expenses"
                value={formatCurrency(data.kpis.purchaseExpenses, ctx?.currencyCode)}
                href="/accounts"
              />
              <StatMetric
                label="Receivables"
                value={formatCurrency(data.kpis.receivables, ctx?.currencyCode)}
                href="/accounts/payments"
              />
              <StatMetric
                label="Payables"
                value={formatCurrency(data.kpis.payables, ctx?.currencyCode)}
                href="/accounts/payments"
              />
              <StatMetric label="Overdue Invoices" value={data.kpis.overdueInvoices} href="/accounts" />
              <StatMetric label="Pending Approvals" value={data.kpis.pendingApprovals} href="/accounts/expenses" />
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <Panel className="lg:col-span-2">
              <PanelHeader
                title="Recent Trips"
                description="Latest operational movements"
                action={
                  <Link to="/operations" className="text-xs font-medium text-blue-700 hover:underline">
                    View all
                  </Link>
                }
              />
              <div className="divide-y divide-border">
                {data.recentTrips.length === 0 ? (
                  <div className="p-6 text-center text-xs text-muted">
                    No trips recorded yet. Create your first trip to begin tracking operations.
                  </div>
                ) : (
                  data.recentTrips.map((trip) => {
                    const cust = trip.customers as unknown as { name: string } | null;
                    const mat = trip.materials as unknown as { name: string } | null;
                    return (
                      <Link
                        key={trip.id}
                        to="/operations"
                        className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs transition-colors hover:bg-canvas md:px-5 md:py-3 md:text-sm"
                      >
                        <div>
                          <div className="font-medium text-ink">
                            {trip.trip_number} · {cust?.name ?? "Customer"}
                          </div>
                          <div className="text-muted">
                            {mat?.name ?? "Material"} · {formatDate(trip.trip_date)}
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <Badge tone={statusTone(trip.operational_status)}>{trip.operational_status}</Badge>
                          <Badge tone={statusTone(trip.delivery_status)}>{trip.delivery_status}</Badge>
                          <span className="font-medium text-ink tabular-nums">
                            {formatCurrency(trip.sales_amount_est, ctx?.currencyCode)}
                          </span>
                        </div>
                      </Link>
                    );
                  })
                )}
              </div>
            </Panel>

            <div className="space-y-4">
              <Panel>
                <PanelHeader
                  title="Vehicle Reminders &amp; Alerts"
                  description="Insurance, tax &amp; maintenance due within 30 days"
                  action={
                    <Link to="/fleet" className="text-xs font-medium text-blue-700 hover:underline">
                      Manage
                    </Link>
                  }
                />
                <div className="divide-y divide-border">
                  {data.documentExpiryAlerts.length === 0 && data.maintenanceAlerts.length === 0 ? (
                    <div className="p-4 text-xs text-muted">
                      All vehicle insurance, tax, and compliance documents are current.
                    </div>
                  ) : (
                    <>
                      {data.documentExpiryAlerts.slice(0, 4).map((d) => {
                        const v = d.vehicles as unknown as { registration_number: string } | null;
                        return (
                          <div key={d.id} className="flex items-center justify-between px-4 py-2 text-xs md:px-5 md:py-2.5 md:text-sm">
                            <span className="font-medium text-ink">
                              {v?.registration_number ?? "Vehicle"} · {d.document_type}
                            </span>
                            <Badge tone="warning">Due {formatDate(d.expiry_date)}</Badge>
                          </div>
                        );
                      })}
                      {data.maintenanceAlerts.slice(0, 2).map((m) => {
                        const v = m.vehicles as unknown as { registration_number: string } | null;
                        return (
                          <div key={m.id} className="flex items-center justify-between px-4 py-2 text-xs">
                            <span className="font-medium text-ink">
                              {v?.registration_number ?? "Vehicle"} · {m.service_type}
                            </span>
                            <Badge tone="warning">{m.status}</Badge>
                          </div>
                        );
                      })}
                    </>
                  )}
                </div>
              </Panel>

              <Panel>
                <PanelHeader title="Recent Business Activity" />
                <div className="divide-y divide-border">
                  {data.recentActivities.length === 0 ? (
                    <div className="p-4 text-xs text-muted">No audit events yet.</div>
                  ) : (
                    data.recentActivities.slice(0, 6).map((act) => (
                      <div key={act.id} className="flex items-center justify-between px-4 py-2 text-xs md:px-5 md:py-2.5 md:text-sm">
                        <span className="font-medium text-ink">{act.action}</span>
                        <span className="text-muted">{formatDate(act.created_at)}</span>
                      </div>
                    ))
                  )}
                </div>
              </Panel>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
