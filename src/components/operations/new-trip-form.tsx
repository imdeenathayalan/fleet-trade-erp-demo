import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Panel, PanelHeader } from "@/components/ui/card";
import { CascadeSelect } from "@/components/motion/menu-motions";
import { SearchableCombobox } from "@/components/ui/searchable-combobox";
import { useAuth } from "@/context/auth-context";
import { getSupabase } from "@/lib/supabase/browser";
import {
  createTripClient,
  lookupApplicableRatesClient,
} from "@/lib/services/erp-service";
import { formatCurrency } from "@/lib/utils";
import { getTodayKolkataDate } from "@/lib/dal/context";

export interface TripFormRefData {
  customers: { id: string; name: string }[];
  suppliers: { id: string; name: string }[];
  quarries: { id: string; name: string; supplier_id: string | null }[];
  materials: { id: string; name: string; default_unit_id: string | null }[];
  units: { id: string; code: string; name: string }[];
  vehicles: { id: string; registration_number: string; vehicle_type: string; availability_status: string }[];
  drivers: { id: string; full_name: string; employee_code: string }[];
  orders: { id: string; order_number: string; customer_id: string }[];
}

export function NewTripForm({
  refData,
  currencyCode,
  onSuccess,
  onCancel,
  onRefDataRefresh,
}: {
  refData: TripFormRefData;
  currencyCode: string;
  onSuccess?: () => void;
  onCancel?: () => void;
  onRefDataRefresh?: () => void;
}) {
  const { ctx } = useAuth();
  const [tripDate, setTripDate] = useState(getTodayKolkataDate());
  const [customerId, setCustomerId] = useState("");
  const [orderId, setOrderId] = useState("");
  const [supplierId, setSupplierId] = useState("");
  const [quarryId, setQuarryId] = useState("");
  const [materialId, setMaterialId] = useState("");
  const [unitId, setUnitId] = useState("");
  const [quantity, setQuantity] = useState("10");
  const [purchaseRate, setPurchaseRate] = useState("0");
  const [sellingRate, setSellingRate] = useState("0");
  const [vehicleId, setVehicleId] = useState("");
  const [driverId, setDriverId] = useState("");
  const [originLocation, setOriginLocation] = useState("");
  const [destinationLocation, setDestinationLocation] = useState("");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [quickAddKind, setQuickAddKind] = useState<"customer" | "supplier" | "quarry" | null>(null);
  const [quickAddName, setQuickAddName] = useState("");
  const [quickAdding, setQuickAdding] = useState(false);

  const filteredOrders = customerId
    ? refData.orders.filter((o) => o.customer_id === customerId)
    : [];

  useEffect(() => {
    if (!materialId || !unitId || !ctx?.organizationId) return;
    let cancelled = false;
    lookupApplicableRatesClient(ctx.organizationId, {
      customerId,
      supplierId,
      materialId,
      unitId,
      tripDate,
    })
      .then((res) => {
        if (cancelled) return;
        if (res.purchaseRate !== null) setPurchaseRate(String(res.purchaseRate));
        if (res.sellingRate !== null) setSellingRate(String(res.sellingRate));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [ctx?.organizationId, customerId, supplierId, materialId, unitId, tripDate]);

  const qtyNum = Number(quantity) || 0;
  const estPurchase = qtyNum * (Number(purchaseRate) || 0);
  const estSales = qtyNum * (Number(sellingRate) || 0);
  const estMargin = estSales - estPurchase;

  async function handleQuickAdd() {
    if (!quickAddKind || !quickAddName.trim() || !ctx) return;
    setQuickAdding(true);
    setError(null);
    const supabase = getSupabase();
    if (quickAddKind === "quarry") {
      const { data: sup, error: supErr } = await supabase
        .from("suppliers")
        .insert({ organization_id: ctx.organizationId, name: quickAddName.trim() })
        .select("id")
        .single();
      if (supErr || !sup) {
        setQuickAdding(false);
        setError(supErr?.message ?? "Quick add failed");
        return;
      }
      const { data: qData, error: qErr } = await supabase
        .from("quarries")
        .insert({
          organization_id: ctx.organizationId,
          name: quickAddName.trim(),
          supplier_id: sup.id,
        })
        .select("id")
        .single();
      setQuickAdding(false);
      if (qErr || !qData) {
        setError(qErr?.message ?? "Quick add quarry failed");
        return;
      }
      setSupplierId(sup.id);
      setQuarryId(qData.id);
    } else {
      const table = quickAddKind === "customer" ? "customers" : "suppliers";
      const { data, error: insErr } = await supabase
        .from(table)
        .insert({ organization_id: ctx.organizationId, name: quickAddName.trim() })
        .select("id")
        .single();
      setQuickAdding(false);
      if (insErr || !data) {
        setError(insErr?.message ?? "Quick add failed");
        return;
      }
      if (quickAddKind === "customer") setCustomerId(data.id);
      else setSupplierId(data.id);
    }
    setQuickAddKind(null);
    setQuickAddName("");
    onRefDataRefresh?.();
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!ctx) return;
    setError(null);
    setSubmitting(true);
    try {
      await createTripClient(ctx, {
        orderId: orderId || null,
        customerId,
        supplierId,
        quarryId: quarryId || null,
        materialId,
        unitId,
        quantity: Number(quantity),
        purchaseRate: Number(purchaseRate),
        sellingRate: Number(sellingRate),
        vehicleId: vehicleId || null,
        driverId: driverId || null,
        tripDate,
        originLocation,
        destinationLocation,
        notes,
      });
      onSuccess?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create trip");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {quickAddKind && (
        <div className="flex flex-wrap items-end gap-2 rounded-md border border-blue-700/30 bg-[#EBF2F7] p-3">
          <div className="min-w-[200px] flex-1">
            <label className="block text-xs font-medium text-ink">
              Quick Add {quickAddKind === "customer" ? "Customer" : quickAddKind === "quarry" ? "Quarry & Supplier" : "Supplier"}
            </label>
            <input
              type="text"
              value={quickAddName}
              onChange={(e) => setQuickAddName(e.target.value)}
              placeholder={`Enter ${quickAddKind} name...`}
              className="mt-1 h-9 w-full rounded border border-border bg-surface px-2.5 text-sm"
            />
          </div>
          <Button type="button" size="sm" disabled={quickAdding} onClick={handleQuickAdd}>
            {quickAdding ? "Saving..." : "Save"}
          </Button>
          <Button type="button" variant="secondary" size="sm" onClick={() => setQuickAddKind(null)}>
            Cancel
          </Button>
        </div>
      )}

      <Panel>
        <PanelHeader
          title="Trip Details"
          action={
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setQuickAddKind("customer")}
                className="rounded border border-border bg-surface px-2 py-1 text-xs font-medium text-blue-700 hover:bg-canvas"
              >
                + Customer
              </button>
              <button
                type="button"
                onClick={() => setQuickAddKind("quarry")}
                className="rounded border border-border bg-surface px-2 py-1 text-xs font-medium text-blue-700 hover:bg-canvas"
              >
                + Quarry
              </button>
            </div>
          }
        />

        <div className="grid grid-cols-1 gap-3.5 p-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="space-y-1">
            <label htmlFor="tripDate" className="block text-xs font-medium text-ink">
              Trip Date *
            </label>
            <input
              id="tripDate"
              type="date"
              value={tripDate}
              onChange={(e) => setTripDate(e.target.value)}
              className="h-9 w-full rounded-md border border-border bg-surface px-2.5 text-sm focus:border-blue-700 focus:outline-none"
            />
          </div>

          <SearchableCombobox
            label="Customer *"
            value={customerId}
            onChange={(val) => {
              setCustomerId(val);
              setOrderId("");
            }}
            options={refData.customers.map((c) => ({ value: c.id, label: c.name }))}
            placeholder="Search customer..."
            canAddNew
            addNewLabel="+ Add"
            onAddNew={(q) => {
              setQuickAddKind("customer");
              setQuickAddName(q);
            }}
          />

          <SearchableCombobox
            label="Quarry / Loading Point *"
            value={quarryId}
            onChange={(val) => {
              setQuarryId(val);
              const qObj = refData.quarries.find((q) => q.id === val);
              if (qObj?.supplier_id) {
                setSupplierId(qObj.supplier_id);
              } else if (qObj) {
                const matchingSup = refData.suppliers.find(
                  (s) => s.name.trim().toLowerCase() === qObj.name.trim().toLowerCase()
                );
                if (matchingSup) setSupplierId(matchingSup.id);
              }
            }}
            options={refData.quarries.map((q) => ({ value: q.id, label: q.name }))}
            placeholder="Search quarry..."
            canAddNew
            addNewLabel="+ Add"
            onAddNew={(q) => {
              setQuickAddKind("quarry");
              setQuickAddName(q);
            }}
          />

          <SearchableCombobox
            label="Billing Supplier (Auto from Quarry)"
            value={supplierId}
            onChange={(val) => {
              setSupplierId(val);
            }}
            options={refData.suppliers.map((s) => ({ value: s.id, label: s.name }))}
            placeholder="Auto-selected from quarry..."
            canAddNew
            addNewLabel="+ Add"
            onAddNew={(q) => {
              setQuickAddKind("quarry");
              setQuickAddName(q);
            }}
          />

          <SearchableCombobox
            label="Material *"
            value={materialId}
            onChange={(val) => {
              setMaterialId(val);
              const mat = refData.materials.find((m) => m.id === val);
              if (mat?.default_unit_id && !unitId) setUnitId(mat.default_unit_id);
            }}
            options={refData.materials.map((m) => ({ value: m.id, label: m.name }))}
            placeholder="Search material..."
          />

          <div className="grid grid-cols-2 gap-2">
            <CascadeSelect
              label="Unit *"
              value={unitId}
              onChange={setUnitId}
              options={refData.units.map((u) => ({ value: u.id, label: u.code }))}
              placeholder="Unit"
            />
            <div className="space-y-1">
              <label htmlFor="quantity" className="block text-xs font-medium text-ink">
                Quantity *
              </label>
              <input
                id="quantity"
                type="number"
                inputMode="decimal"
                step="0.001"
                min="0.001"
                required
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="h-9 w-full rounded-md border border-border bg-surface px-2.5 text-sm tabular-nums focus:border-blue-700 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <label htmlFor="purchaseRate" className="block text-xs font-medium text-ink">
                Purchase Rate
              </label>
              <input
                id="purchaseRate"
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0"
                value={purchaseRate}
                onChange={(e) => setPurchaseRate(e.target.value)}
                className="h-10 w-full rounded-md border border-border bg-surface px-2.5 text-sm tabular-nums focus:border-blue-700 focus:outline-none"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="purchaseAmount" className="block text-xs font-medium text-ink">
                Purchase Amount
              </label>
              <input
                id="purchaseAmount"
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0"
                value={estPurchase ? estPurchase.toFixed(2) : ""}
                placeholder="0.00"
                onChange={(e) => {
                  const amt = Number(e.target.value);
                  if (qtyNum > 0 && Number.isFinite(amt) && amt >= 0) {
                    setPurchaseRate(String(Number((amt / qtyNum).toFixed(6))));
                  }
                }}
                className="h-10 w-full rounded-md border border-border bg-surface px-2.5 text-sm tabular-nums focus:border-blue-700 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <label htmlFor="sellingRate" className="block text-xs font-medium text-ink">
                Selling Rate
              </label>
              <input
                id="sellingRate"
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0"
                value={sellingRate}
                onChange={(e) => setSellingRate(e.target.value)}
                className="h-10 w-full rounded-md border border-border bg-surface px-2.5 text-sm tabular-nums focus:border-blue-700 focus:outline-none"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="sellingAmount" className="block text-xs font-medium text-ink">
                Selling Amount
              </label>
              <input
                id="sellingAmount"
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0"
                value={estSales ? estSales.toFixed(2) : ""}
                placeholder="0.00"
                onChange={(e) => {
                  const amt = Number(e.target.value);
                  if (qtyNum > 0 && Number.isFinite(amt) && amt >= 0) {
                    setSellingRate(String(Number((amt / qtyNum).toFixed(6))));
                  }
                }}
                className="h-10 w-full rounded-md border border-border bg-surface px-2.5 text-sm tabular-nums focus:border-blue-700 focus:outline-none"
              />
            </div>
          </div>

          <SearchableCombobox
            label="Vehicle"
            value={vehicleId}
            onChange={setVehicleId}
            options={refData.vehicles.map((v) => ({
              value: v.id,
              label: v.registration_number,
              meta: v.availability_status,
            }))}
            placeholder="Assign vehicle..."
          />

          <SearchableCombobox
            label="Driver"
            value={driverId}
            onChange={setDriverId}
            options={refData.drivers.map((d) => ({
              value: d.id,
              label: d.full_name,
              meta: d.employee_code,
            }))}
            placeholder="Assign driver..."
          />

          <div className="space-y-1">
            <label htmlFor="origin" className="block text-xs font-medium text-ink">
              Origin / Loading Point
            </label>
            <input
              id="origin"
              type="text"
              value={originLocation}
              onChange={(e) => setOriginLocation(e.target.value)}
              placeholder="Quarry / Plant"
              className="h-9 w-full rounded-md border border-border bg-surface px-2.5 text-sm focus:border-blue-700 focus:outline-none"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="destination" className="block text-xs font-medium text-ink">
              Drop Point / Site
            </label>
            <input
              id="destination"
              type="text"
              value={destinationLocation}
              onChange={(e) => setDestinationLocation(e.target.value)}
              placeholder="Customer delivery site"
              className="h-9 w-full rounded-md border border-border bg-surface px-2.5 text-sm focus:border-blue-700 focus:outline-none"
            />
          </div>

          {filteredOrders.length > 0 && (
            <CascadeSelect
              label="Link to Order"
              value={orderId}
              onChange={setOrderId}
              options={filteredOrders.map((o) => ({ value: o.id, label: o.order_number }))}
              placeholder="Optional order"
            />
          )}

          <div className="space-y-1 sm:col-span-2 lg:col-span-3">
            <label htmlFor="notes" className="block text-xs font-medium text-ink">
              Remarks / Notes
            </label>
            <input
              id="notes"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional weighbridge or dispatch instructions"
              className="h-9 w-full rounded-md border border-border bg-surface px-2.5 text-sm focus:border-blue-700 focus:outline-none"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-border bg-canvas px-4 py-3 text-xs">
          <div className="flex flex-wrap gap-6 tabular-nums">
            <span>
              Est. Purchase: <strong>{formatCurrency(estPurchase, currencyCode)}</strong>
            </span>
            <span>
              Est. Sales: <strong>{formatCurrency(estSales, currencyCode)}</strong>
            </span>
            <span className="text-[#1B5E4A]">
              Est. Margin: <strong>{formatCurrency(estMargin, currencyCode)}</strong>
            </span>
          </div>
          <div className="flex items-center gap-2">
            {onCancel && (
              <Button variant="secondary" onClick={onCancel}>
                Cancel
              </Button>
            )}
            <Button
              type="submit"
              disabled={submitting || !customerId || !supplierId || !materialId || !unitId}
            >
              {submitting ? "Saving Trip..." : "Save Trip"}
            </Button>
          </div>
        </div>
      </Panel>

      {error && (
        <div className="rounded border border-[#E6C7C3] bg-[#F7EAE8] px-3 py-2 text-xs text-[#8A2C23]">
          {error}
        </div>
      )}
    </form>
  );
}
