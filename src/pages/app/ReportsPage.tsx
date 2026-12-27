import { useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "@/context/auth-context";
import { getSupabase } from "@/lib/supabase/browser";
import { downloadCsv, toCsv } from "@/lib/dal/reports";
import { Panel } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  ArrowLeftIcon,
  DownloadIcon,
  FleetIcon,
  InvoicesIcon,
  PeopleIcon,
  TripsIcon,
} from "@/components/icons/inaivo-icons";

export default function ReportsPage() {
  const { ctx, can } = useAuth();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lastExport, setLastExport] = useState<string | null>(null);

  if (!ctx) return null;

  async function exportReport(kind: "trips" | "sales" | "fuel" | "salary") {
    if (!ctx) return;
    setBusy(kind);
    setError(null);
    setLastExport(null);

    try {
      const supabase = getSupabase();
      if (kind === "trips") {
        const [{ data, error: err }, custRes, matRes] = await Promise.all([
          supabase
            .from("trips")
            .select(
              "trip_number, trip_date, customer_id, material_id, operational_status, delivery_status, billing_status, payment_status, quantity, purchase_rate_snapshot, selling_rate_snapshot",
            )
            .eq("organization_id", ctx.organizationId)
            .order("trip_date", { ascending: false })
            .limit(2000),
          supabase.from("customers").select("id, name").eq("organization_id", ctx.organizationId),
          supabase.from("materials").select("id, name").eq("organization_id", ctx.organizationId),
        ]);
        if (err) throw err;
        const custMap = new Map((custRes.data ?? []).map((c) => [c.id, c.name]));
        const matMap = new Map((matRes.data ?? []).map((m) => [m.id, m.name]));
        const headers = [
          "Trip Number",
          "Trip Date",
          "Customer",
          "Material",
          "Quantity",
          "Purchase Rate",
          "Selling Rate",
          "Operational Status",
          "Delivery Status",
          "Billing Status",
          "Payment Status",
        ];
        const rows = (data ?? []).map((r) => [
          r.trip_number,
          r.trip_date,
          custMap.get(r.customer_id) ?? "",
          matMap.get(r.material_id) ?? "",
          r.quantity,
          r.purchase_rate_snapshot,
          r.selling_rate_snapshot,
          r.operational_status,
          r.delivery_status,
          r.billing_status,
          r.payment_status,
        ]);
        downloadCsv(`inaivo-trips-${new Date().toISOString().slice(0, 10)}.csv`, toCsv(headers, rows));
        setLastExport(`Exported ${rows.length} trip rows.`);
      } else if (kind === "sales") {
        const [{ data, error: err }, custRes] = await Promise.all([
          supabase
            .from("sales_invoices")
            .select(
              "invoice_number, invoice_date, due_date, customer_id, document_status, payment_status, subtotal, tax_amount, total_amount, paid_amount, balance_amount",
            )
            .eq("organization_id", ctx.organizationId)
            .order("invoice_date", { ascending: false })
            .limit(2000),
          supabase.from("customers").select("id, name").eq("organization_id", ctx.organizationId),
        ]);
        if (err) throw err;
        const custMap = new Map((custRes.data ?? []).map((c) => [c.id, c.name]));
        const headers = [
          "Invoice Number",
          "Invoice Date",
          "Due Date",
          "Customer",
          "Document Status",
          "Payment Status",
          "Subtotal",
          "Tax Amount",
          "Total Amount",
          "Paid Amount",
          "Balance Amount",
        ];
        const rows = (data ?? []).map((r) => [
          r.invoice_number,
          r.invoice_date,
          r.due_date ?? "",
          custMap.get(r.customer_id) ?? "",
          r.document_status,
          r.payment_status,
          r.subtotal,
          r.tax_amount,
          r.total_amount,
          r.paid_amount,
          r.balance_amount,
        ]);
        downloadCsv(`inaivo-sales-invoices-${new Date().toISOString().slice(0, 10)}.csv`, toCsv(headers, rows));
        setLastExport(`Exported ${rows.length} sales invoice rows.`);
      } else if (kind === "fuel") {
        const [{ data, error: err }, vehRes] = await Promise.all([
          supabase
            .from("fuel_entries")
            .select(
              "fuel_date, vehicle_id, liters, rate_per_liter, total_amount, odometer_reading, station_name",
            )
            .eq("organization_id", ctx.organizationId)
            .order("fuel_date", { ascending: false })
            .limit(2000),
          supabase.from("vehicles").select("id, registration_number").eq("organization_id", ctx.organizationId),
        ]);
        if (err) throw err;
        const vehMap = new Map((vehRes.data ?? []).map((v) => [v.id, v.registration_number]));
        const headers = [
          "Fuel Date",
          "Vehicle",
          "Liters",
          "Rate Per Liter",
          "Total Amount",
          "Odometer Reading",
          "Station Name",
        ];
        const rows = (data ?? []).map((r) => [
          r.fuel_date,
          vehMap.get(r.vehicle_id) ?? "",
          r.liters,
          r.rate_per_liter,
          r.total_amount,
          r.odometer_reading ?? "",
          r.station_name ?? "",
        ]);
        downloadCsv(`inaivo-fuel-${new Date().toISOString().slice(0, 10)}.csv`, toCsv(headers, rows));
        setLastExport(`Exported ${rows.length} fuel log rows.`);
      } else if (kind === "salary") {
        if (!can("hr.salary.view")) {
          throw new Error("You do not have permission to export salary records.");
        }
        const [{ data, error: err }, empRes] = await Promise.all([
          supabase
            .from("salary_records")
            .select(
              "employee_id, effective_from, basic_salary, allowances, deductions, net_monthly_salary",
            )
            .eq("organization_id", ctx.organizationId)
            .order("effective_from", { ascending: false })
            .limit(1000),
          supabase.from("employees").select("id, employee_code, full_name").eq("organization_id", ctx.organizationId),
        ]);
        if (err) throw err;
        const empMap = new Map((empRes.data ?? []).map((e) => [e.id, e]));
        const headers = [
          "Employee Code",
          "Full Name",
          "Effective From",
          "Basic Salary",
          "Allowances",
          "Deductions",
          "Net Monthly Salary",
        ];
        const rows = (data ?? []).map((r) => {
          const emp = empMap.get(r.employee_id);
          return [
            emp?.employee_code ?? "",
            emp?.full_name ?? "",
            r.effective_from,
            r.basic_salary,
            r.allowances,
            r.deductions,
            r.net_monthly_salary,
          ];
        });
        downloadCsv(`inaivo-salary-${new Date().toISOString().slice(0, 10)}.csv`, toCsv(headers, rows));
        setLastExport(`Exported ${rows.length} salary rows.`);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Export failed");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-lg font-semibold text-ink sm:text-xl md:text-2xl">Reports &amp; Downloads</h1>
          <p className="text-xs text-muted sm:text-sm">
            Download spreadsheet reports (CSV) for your company records
          </p>
        </div>
        <Link
          to="/settings"
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md border border-border bg-white px-3.5 text-sm font-medium text-ink hover:bg-canvas sm:min-h-[38px] sm:text-xs"
        >
          <ArrowLeftIcon className="h-4 w-4" />
          <span>Back to Settings</span>
        </Link>
      </div>

      {error && (
        <div className="rounded-md border border-danger-border bg-danger-bg px-3 py-2 text-xs text-danger-text">
          {error}
        </div>
      )}
      {lastExport && (
        <div className="rounded-md border border-success-border bg-success-bg px-3 py-2 text-xs text-success-text">
          {lastExport}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Panel className="p-4">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-border bg-canvas text-blue-700">
              <TripsIcon className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="text-sm font-semibold text-ink">Operations Trip Register</h2>
              <p className="mt-0.5 text-xs text-muted">
                Trips, quantities, purchase &amp; selling rates, delivery and billing statuses
              </p>
              <Button
                className="mt-3 w-full sm:w-auto"
                onClick={() => void exportReport("trips")}
                disabled={busy !== null}
              >
                <DownloadIcon className="h-4 w-4" />
                {busy === "trips" ? "Exporting..." : "Download Trips CSV"}
              </Button>
            </div>
          </div>
        </Panel>

        <Panel className="p-4">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-border bg-canvas text-blue-700">
              <InvoicesIcon className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="text-sm font-semibold text-ink">Sales Invoice Register</h2>
              <p className="mt-0.5 text-xs text-muted">
                Posted and draft customer invoices, GST tax totals, paid amounts, and balances
              </p>
              <Button
                className="mt-3 w-full sm:w-auto"
                onClick={() => void exportReport("sales")}
                disabled={busy !== null || !can("accounts.invoices.view")}
              >
                <DownloadIcon className="h-4 w-4" />
                {busy === "sales" ? "Exporting..." : "Download Sales CSV"}
              </Button>
            </div>
          </div>
        </Panel>

        <Panel className="p-4">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-border bg-canvas text-blue-700">
              <FleetIcon className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="text-sm font-semibold text-ink">Fleet Fuel Register</h2>
              <p className="mt-0.5 text-xs text-muted">
                Vehicle-wise fuel liters, rates per liter, total spend, and odometer readings
              </p>
              <Button
                className="mt-3 w-full sm:w-auto"
                onClick={() => void exportReport("fuel")}
                disabled={busy !== null || !can("fleet.view")}
              >
                <DownloadIcon className="h-4 w-4" />
                {busy === "fuel" ? "Exporting..." : "Download Fuel CSV"}
              </Button>
            </div>
          </div>
        </Panel>

        {can("hr.salary.view") && (
          <Panel className="p-4">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-border bg-canvas text-blue-700">
                <PeopleIcon className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <h2 className="text-sm font-semibold text-ink">HR Salary Register</h2>
                <p className="mt-0.5 text-xs text-muted">
                  Restricted payroll master export (basic, allowances, deductions, net salary)
                </p>
                <Button
                  className="mt-3 w-full sm:w-auto"
                  onClick={() => void exportReport("salary")}
                  disabled={busy !== null}
                >
                  <DownloadIcon className="h-4 w-4" />
                  {busy === "salary" ? "Exporting..." : "Download Salary CSV"}
                </Button>
              </div>
            </div>
          </Panel>
        )}
      </div>
    </div>
  );
}
