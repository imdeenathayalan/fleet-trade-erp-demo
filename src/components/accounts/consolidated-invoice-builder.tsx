import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Panel, PanelHeader } from "@/components/ui/card";
import { useAuth } from "@/context/auth-context";
import { getSupabase } from "@/lib/supabase/browser";
import { getTodayKolkataDate } from "@/lib/dal/context";
import { formatCurrency } from "@/lib/utils";

interface BillableTrip {
  id: string;
  trip_number: string;
  customer_id: string;
  sales_amount_est: number;
  customers: { name: string } | null;
}

export function ConsolidatedInvoiceBuilder({
  billableTrips,
  currencyCode,
  onChanged,
}: {
  billableTrips: BillableTrip[];
  currencyCode: string;
  onChanged?: () => void;
}) {
  const { ctx } = useAuth();
  const [open, setOpen] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [invoiceDate, setInvoiceDate] = useState(getTodayKolkataDate());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (billableTrips.length === 0) return null;

  const firstTrip = billableTrips.find((t) => selectedIds.includes(t.id));
  const activeCustomerId = firstTrip?.customer_id ?? null;

  function toggleTrip(trip: BillableTrip) {
    setError(null);
    if (selectedIds.includes(trip.id)) {
      setSelectedIds((prev) => prev.filter((id) => id !== trip.id));
    } else {
      if (activeCustomerId && trip.customer_id !== activeCustomerId) {
        setError("Select trips belonging to the same customer for one invoice.");
        return;
      }
      setSelectedIds((prev) => [...prev, trip.id]);
    }
  }

  async function handleCreate() {
    if (!activeCustomerId || selectedIds.length === 0 || !ctx) return;
    setSaving(true);
    setError(null);
    const supabase = getSupabase();
    const { error: err } = await supabase.rpc("create_consolidated_sales_invoice", {
      p_org_id: ctx.organizationId,
      p_customer_id: activeCustomerId,
      p_invoice_date: invoiceDate,
      p_due_date: null,
      p_trip_ids: selectedIds,
      p_notes: null,
    });
    setSaving(false);
    if (err) {
      setError(err.message);
      return;
    }
    setSelectedIds([]);
    setOpen(false);
    onChanged?.();
  }

  return (
    <div className="space-y-3">
      <Button size="sm" onClick={() => setOpen((v) => !v)}>
        {open ? "Close Invoice Builder" : `+ Create Sales Invoice (${billableTrips.length} verified trips)`}
      </Button>

      {error && (
        <div className="rounded border border-[#E6C7C3] bg-[#F7EAE8] px-3 py-2 text-xs text-[#8A2C23]">
          {error}
        </div>
      )}

      {open && (
        <Panel>
          <PanelHeader
            title="Consolidate Verified Trips into Sales Invoice"
            action={
              <div className="flex items-center gap-2">
                <input
                  type="date"
                  value={invoiceDate}
                  onChange={(e) => setInvoiceDate(e.target.value)}
                  className="h-8 rounded border border-border px-2 text-xs"
                />
                <Button
                  size="sm"
                  disabled={saving || selectedIds.length === 0}
                  onClick={handleCreate}
                >
                  {saving ? "Creating..." : `Create Invoice (${selectedIds.length})`}
                </Button>
              </div>
            }
          />
          <div className="divide-y divide-border">
            {billableTrips.map((t) => {
              const checked = selectedIds.includes(t.id);
              return (
                <label
                  key={t.id}
                  className="flex cursor-pointer items-center justify-between px-4 py-2.5 text-xs hover:bg-canvas"
                >
                  <div className="flex items-center gap-2.5">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleTrip(t)}
                    />
                    <span className="font-mono font-semibold text-ink">{t.trip_number}</span>
                    <span className="text-muted">{t.customers?.name ?? "Customer"}</span>
                  </div>
                  <span className="font-medium tabular-nums">
                    {formatCurrency(t.sales_amount_est, currencyCode)}
                  </span>
                </label>
              );
            })}
          </div>
        </Panel>
      )}
    </div>
  );
}
