import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Panel, PanelHeader } from "@/components/ui/card";
import { useAuth } from "@/context/auth-context";
import { getSupabase } from "@/lib/supabase/browser";
import { getTodayKolkataDate } from "@/lib/dal/context";
import { formatCurrency } from "@/lib/utils";

interface PurchaseBillableTrip {
  id: string;
  trip_number: string;
  supplier_id: string;
  purchase_amount_est: number;
  suppliers: { name: string } | null;
}

export function PurchaseInvoiceBuilder({
  billableTrips,
  currencyCode,
  onChanged,
}: {
  billableTrips: PurchaseBillableTrip[];
  currencyCode: string;
  onChanged?: () => void;
}) {
  const { ctx } = useAuth();
  const [open, setOpen] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [invoiceDate, setInvoiceDate] = useState(getTodayKolkataDate());
  const [supplierRef, setSupplierRef] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (billableTrips.length === 0) return null;

  const firstTrip = billableTrips.find((t) => selectedIds.includes(t.id));
  const activeSupplierId = firstTrip?.supplier_id ?? null;

  function toggleTrip(trip: PurchaseBillableTrip) {
    setError(null);
    if (selectedIds.includes(trip.id)) {
      setSelectedIds((prev) => prev.filter((id) => id !== trip.id));
    } else {
      if (activeSupplierId && trip.supplier_id !== activeSupplierId) {
        setError("Select trips belonging to the same supplier/quarry for one purchase invoice.");
        return;
      }
      setSelectedIds((prev) => [...prev, trip.id]);
    }
  }

  async function handleCreate() {
    if (!activeSupplierId || selectedIds.length === 0 || !ctx) return;
    setSaving(true);
    setError(null);
    const { error: err } = await getSupabase().rpc("create_purchase_invoice" as never, {
      p_org_id: ctx.organizationId,
      p_supplier_id: activeSupplierId,
      p_invoice_date: invoiceDate,
      p_due_date: null,
      p_supplier_invoice_ref: supplierRef.trim() || null,
      p_trip_ids: selectedIds,
      p_notes: null,
    } as never);
    setSaving(false);
    if (err) {
      setError(err.message);
      return;
    }
    setSelectedIds([]);
    setSupplierRef("");
    setOpen(false);
    onChanged?.();
  }

  return (
    <div className="space-y-3">
      <Button size="sm" variant="secondary" onClick={() => setOpen((v) => !v)}>
        {open
          ? "Close Quarry Bill Builder"
          : `+ Create Quarry Purchase Invoice (${billableTrips.length} trips)`}
      </Button>

      {error && (
        <div className="rounded border border-danger-border bg-danger-bg px-3 py-2 text-xs text-danger-text">
          {error}
        </div>
      )}

      {open && (
        <Panel>
          <PanelHeader
            title="Create Supplier / Quarry Purchase Invoice"
            description="Select verified trips for one supplier"
          />
          <div className="space-y-3 p-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="pinv-date" className="mb-1 block text-xs font-medium text-ink">
                  Invoice Date *
                </label>
                <input
                  id="pinv-date"
                  type="date"
                  value={invoiceDate}
                  onChange={(e) => setInvoiceDate(e.target.value)}
                  className="h-10 w-full rounded border border-border px-2.5 text-sm"
                />
              </div>
              <div>
                <label htmlFor="pinv-ref" className="mb-1 block text-xs font-medium text-ink">
                  Quarry Bill / Ref #
                </label>
                <input
                  id="pinv-ref"
                  type="text"
                  value={supplierRef}
                  onChange={(e) => setSupplierRef(e.target.value)}
                  placeholder="Optional quarry bill number"
                  className="h-10 w-full rounded border border-border px-2.5 text-sm"
                />
              </div>
            </div>
            <div className="max-h-52 divide-y divide-border overflow-y-auto rounded border border-border">
              {billableTrips.map((trip) => (
                <label
                  key={trip.id}
                  className="flex cursor-pointer items-center justify-between px-3 py-2.5 text-xs hover:bg-canvas"
                >
                  <span className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={selectedIds.includes(trip.id)}
                      onChange={() => toggleTrip(trip)}
                    />
                    <span className="font-mono font-medium">{trip.trip_number}</span>
                    <span className="text-muted">· {trip.suppliers?.name}</span>
                  </span>
                  <span className="font-medium tabular-nums">
                    {formatCurrency(trip.purchase_amount_est, currencyCode)}
                  </span>
                </label>
              ))}
            </div>
            <Button
              size="sm"
              disabled={saving || selectedIds.length === 0}
              onClick={() => void handleCreate()}
            >
              {saving ? "Creating..." : `Create Purchase Invoice (${selectedIds.length} trips)`}
            </Button>
          </div>
        </Panel>
      )}
    </div>
  );
}
