import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Panel, PanelHeader } from "@/components/ui/card";
import { useAuth } from "@/context/auth-context";
import { getSupabase } from "@/lib/supabase/browser";
import { getTodayKolkataDate } from "@/lib/dal/context";

export function FleetActions({
  vehicles,
  onChanged,
}: {
  vehicles: { id: string; registration_number: string }[];
  onChanged?: () => void;
}) {
  const { ctx } = useAuth();
  const [tab, setTab] = useState<"vehicle" | "fuel" | "maintenance" | "document" | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [regNo, setRegNo] = useState("");
  const [vehType, setVehType] = useState("Tipper");
  const [capacity, setCapacity] = useState("");
  const [vehicleId, setVehicleId] = useState(vehicles[0]?.id ?? "");
  const [entryDate, setEntryDate] = useState(getTodayKolkataDate());
  const [liters, setLiters] = useState("");
  const [ratePerLiter, setRatePerLiter] = useState("");
  const [serviceType, setServiceType] = useState("");
  const [cost, setCost] = useState("");
  const [docType, setDocType] = useState<"insurance" | "registration" | "permit" | "fitness" | "pollution" | "other">("insurance");
  const [docNumber, setDocNumber] = useState("");
  const [expiryDate, setExpiryDate] = useState(getTodayKolkataDate());

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!ctx) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    const supabase = getSupabase();

    if (tab === "vehicle") {
      const { error: err } = await supabase.from("vehicles").insert({
        organization_id: ctx.organizationId,
        branch_id: ctx.branchId,
        registration_number: regNo.trim().toUpperCase(),
        vehicle_type: vehType.trim(),
        capacity_tons: capacity ? Number(capacity) : null,
        current_odometer: 0,
      });
      setSaving(false);
      if (err) return setError(err.message);
      setRegNo("");
      setCapacity("");
      setSuccess("Vehicle registered.");
    } else if (tab === "fuel") {
      const { error: err } = await supabase.from("fuel_entries").insert({
        organization_id: ctx.organizationId,
        vehicle_id: vehicleId,
        fuel_date: entryDate,
        liters: Number(liters),
        rate_per_liter: Number(ratePerLiter),
        created_by: ctx.userId,
      });
      setSaving(false);
      if (err) return setError(err.message);
      setLiters("");
      setRatePerLiter("");
      setSuccess("Fuel entry logged.");
    } else if (tab === "maintenance") {
      const { error: err } = await supabase.from("maintenance_records").insert({
        organization_id: ctx.organizationId,
        vehicle_id: vehicleId,
        service_date: entryDate,
        service_type: serviceType,
        cost: Number(cost),
        status: "completed",
        created_by: ctx.userId,
      });
      setSaving(false);
      if (err) return setError(err.message);
      setServiceType("");
      setCost("");
      setSuccess("Maintenance record saved.");
    } else if (tab === "document") {
      const { error: err } = await supabase.from("vehicle_documents").insert({
        organization_id: ctx.organizationId,
        vehicle_id: vehicleId,
        document_type: docType,
        document_number: docNumber.trim() || null,
        expiry_date: expiryDate,
      });
      setSaving(false);
      if (err) return setError(err.message);
      setDocNumber("");
      setSuccess("Vehicle reminder saved.");
    }

    setTab(null);
    onChanged?.();
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" onClick={() => setTab(tab === "vehicle" ? null : "vehicle")}>
          + Add Vehicle
        </Button>
        <Button size="sm" variant="secondary" onClick={() => setTab(tab === "fuel" ? null : "fuel")}>
          + Log Fuel
        </Button>
        <Button
          size="sm"
          variant="secondary"
          onClick={() => setTab(tab === "maintenance" ? null : "maintenance")}
        >
          + Log Maintenance
        </Button>
        <Button
          size="sm"
          variant="secondary"
          onClick={() => setTab(tab === "document" ? null : "document")}
        >
          + Add Reminder / Doc
        </Button>
      </div>

      {success && (
        <div className="rounded border border-[#C5DED4] bg-[#E8F2EE] px-3 py-2 text-xs text-[#1B5E4A]">
          {success}
        </div>
      )}
      {error && (
        <div className="rounded border border-[#E6C7C3] bg-[#F7EAE8] px-3 py-2 text-xs text-[#8A2C23]">
          {error}
        </div>
      )}

      {tab && (
        <Panel>
          <PanelHeader
            title={
              tab === "vehicle"
                ? "Add Vehicle"
                : tab === "fuel"
                  ? "Log Fuel Entry"
                  : tab === "document"
                    ? "Add Vehicle Reminder (Insurance / Tax / FC / Permit)"
                    : "Log Maintenance"
            }
          />
          <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-4 sm:items-end">
            {tab === "vehicle" ? (
              <>
                <div>
                  <label htmlFor="veh-reg" className="mb-1 block text-xs font-medium text-ink">
                    Registration No *
                  </label>
                  <input
                    id="veh-reg"
                    type="text"
                    required
                    placeholder="e.g. TN01AB1234"
                    value={regNo}
                    onChange={(e) => setRegNo(e.target.value)}
                    className="h-10 w-full rounded border border-border px-2.5 text-sm uppercase"
                  />
                </div>
                <div>
                  <label htmlFor="veh-type" className="mb-1 block text-xs font-medium text-ink">
                    Vehicle Type *
                  </label>
                  <input
                    id="veh-type"
                    type="text"
                    required
                    placeholder="Tipper / Taurus"
                    value={vehType}
                    onChange={(e) => setVehType(e.target.value)}
                    className="h-10 w-full rounded border border-border px-2.5 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="veh-cap" className="mb-1 block text-xs font-medium text-ink">
                    Capacity (Tons)
                  </label>
                  <input
                    id="veh-cap"
                    type="number"
                    inputMode="decimal"
                    step="0.5"
                    placeholder="e.g. 25"
                    value={capacity}
                    onChange={(e) => setCapacity(e.target.value)}
                    className="h-10 w-full rounded border border-border px-2.5 text-sm"
                  />
                </div>
              </>
            ) : (
              <>
                <div>
                  <label htmlFor="flt-veh" className="mb-1 block text-xs font-medium text-ink">
                    Vehicle *
                  </label>
                  <select
                    id="flt-veh"
                    required
                    value={vehicleId}
                    onChange={(e) => setVehicleId(e.target.value)}
                    className="h-10 w-full rounded border border-border bg-surface px-2.5 text-sm"
                  >
                    <option value="">Select vehicle...</option>
                    {vehicles.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.registration_number}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="flt-date" className="mb-1 block text-xs font-medium text-ink">
                    Date *
                  </label>
                  <input
                    id="flt-date"
                    type="date"
                    required
                    value={entryDate}
                    onChange={(e) => setEntryDate(e.target.value)}
                    className="h-10 w-full rounded border border-border px-2.5 text-sm"
                  />
                </div>
                {tab === "fuel" ? (
                  <>
                    <div>
                      <label htmlFor="flt-liters" className="mb-1 block text-xs font-medium text-ink">
                        Liters *
                      </label>
                      <input
                        id="flt-liters"
                        type="number"
                        inputMode="decimal"
                        step="0.01"
                        required
                        placeholder="0.00"
                        value={liters}
                        onChange={(e) => setLiters(e.target.value)}
                        className="h-10 w-full rounded border border-border px-2.5 text-sm"
                      />
                    </div>
                    <div>
                      <label htmlFor="flt-rate" className="mb-1 block text-xs font-medium text-ink">
                        Rate / Liter *
                      </label>
                      <input
                        id="flt-rate"
                        type="number"
                        inputMode="decimal"
                        step="0.01"
                        required
                        placeholder="0.00"
                        value={ratePerLiter}
                        onChange={(e) => setRatePerLiter(e.target.value)}
                        className="h-10 w-full rounded border border-border px-2.5 text-sm"
                      />
                    </div>
                  </>
                ) : tab === "document" ? (
                  <>
                    <div>
                      <label htmlFor="flt-doctype" className="mb-1 block text-xs font-medium text-ink">
                        Reminder Type *
                      </label>
                      <select
                        id="flt-doctype"
                        value={docType}
                        onChange={(e) => setDocType(e.target.value as typeof docType)}
                        className="h-10 w-full rounded border border-border bg-surface px-2.5 text-sm"
                      >
                        <option value="insurance">Insurance</option>
                        <option value="registration">Road Tax / RC</option>
                        <option value="permit">Permit</option>
                        <option value="fitness">Fitness Certificate (FC)</option>
                        <option value="pollution">Pollution (PUC)</option>
                        <option value="other">Other Tax / Reminder</option>
                      </select>
                    </div>
                    <div>
                      <label htmlFor="flt-docno" className="mb-1 block text-xs font-medium text-ink">
                        Policy / Receipt No.
                      </label>
                      <input
                        id="flt-docno"
                        type="text"
                        placeholder="e.g. Road Tax Q4 / Policy #"
                        value={docNumber}
                        onChange={(e) => setDocNumber(e.target.value)}
                        className="h-10 w-full rounded border border-border px-2.5 text-sm"
                      />
                    </div>
                    <div>
                      <label htmlFor="flt-exp" className="mb-1 block text-xs font-medium text-ink">
                        Expiry / Due Date *
                      </label>
                      <input
                        id="flt-exp"
                        type="date"
                        required
                        value={expiryDate}
                        onChange={(e) => setExpiryDate(e.target.value)}
                        className="h-10 w-full rounded border border-border px-2.5 text-sm"
                      />
                    </div>
                  </>
                ) : (
                  <>
                    <div>
                      <label htmlFor="flt-srv" className="mb-1 block text-xs font-medium text-ink">
                        Service Type *
                      </label>
                      <input
                        id="flt-srv"
                        type="text"
                        required
                        placeholder="Oil change, Tyres..."
                        value={serviceType}
                        onChange={(e) => setServiceType(e.target.value)}
                        className="h-10 w-full rounded border border-border px-2.5 text-sm"
                      />
                    </div>
                    <div>
                      <label htmlFor="flt-cost" className="mb-1 block text-xs font-medium text-ink">
                        Cost *
                      </label>
                      <input
                        id="flt-cost"
                        type="number"
                        inputMode="decimal"
                        step="0.01"
                        required
                        placeholder="0.00"
                        value={cost}
                        onChange={(e) => setCost(e.target.value)}
                        className="h-10 w-full rounded border border-border px-2.5 text-sm"
                      />
                    </div>
                  </>
                )}
              </>
            )}
            <div className="flex items-center gap-2">
              <Button type="submit" size="sm" className="h-10" disabled={saving}>
                {saving ? "Saving..." : "Save"}
              </Button>
              <Button type="button" size="sm" variant="ghost" className="h-10" onClick={() => setTab(null)}>
                Cancel
              </Button>
            </div>
          </form>
        </Panel>
      )}
    </div>
  );
}
