import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Panel, PanelHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { LabelTabGroup } from "@/components/motion/table-tab-motions";
import { useAuth } from "@/context/auth-context";
import { getSupabase } from "@/lib/supabase/browser";
import { getTodayKolkataDate } from "@/lib/dal/context";
import { formatCurrency } from "@/lib/utils";

interface Props {
  materials: { id: string; name: string; hsn_code: string | null; default_unit_id: string | null; default_tax_rate: number; is_active: boolean }[];
  customers: { id: string; name: string; gstin: string | null; phone: string | null; is_active: boolean }[];
  suppliers: { id: string; name: string; gstin: string | null; phone: string | null; is_active: boolean }[];
  quarries: { id: string; name: string; location: string | null; is_active: boolean }[];
  units: { id: string; code: string; name: string }[];
  rateCards: {
    id: string;
    rate_type: string;
    name: string;
    effective_from: string;
    rate_card_items: { rate: number; materials: { name: string } | null; units: { code: string } | null }[];
  }[];
  currencyCode: string;
  onChanged?: () => void;
}

export function MastersManager({
  materials,
  customers,
  suppliers,
  quarries,
  units,
  rateCards,
  currencyCode,
  onChanged,
}: Props) {
  const { ctx } = useAuth();
  const [tab, setTab] = useState("materials");
  const [search, setSearch] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [matName, setMatName] = useState("");
  const [matHsn, setMatHsn] = useState("");
  const [matUnitId, setMatUnitId] = useState(units[0]?.id ?? "");
  const [matTax, setMatTax] = useState("5");
  const [matPurchaseRate, setMatPurchaseRate] = useState("");
  const [matSellingRate, setMatSellingRate] = useState("");

  const [partyName, setPartyName] = useState("");
  const [partyGstin, setPartyGstin] = useState("");
  const [partyPhone, setPartyPhone] = useState("");

  const [quarryName, setQuarryName] = useState("");
  const [quarrySupplierId, setQuarrySupplierId] = useState("");
  const [quarryLoc, setQuarryLoc] = useState("");
  const [quarryPhone, setQuarryPhone] = useState("");
  const [autoCreateSupplier, setAutoCreateSupplier] = useState(true);

  const [rcType, setRcType] = useState<"purchase" | "selling">("selling");
  const [rcName, setRcName] = useState("");
  const [rcPartyId, setRcPartyId] = useState("");
  const [rcMaterialId, setRcMaterialId] = useState(materials[0]?.id ?? "");
  const [rcUnitId, setRcUnitId] = useState(units[0]?.id ?? "");
  const [rcRate, setRcRate] = useState("");

  const q = search.trim().toLowerCase();

  async function handleAddMaterial(e: React.FormEvent) {
    e.preventDefault();
    if (!ctx) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    const supabase = getSupabase();
    const resolvedUnitId = matUnitId || units[0]?.id || null;
    const { data: matRow, error: err } = await supabase
      .from("materials")
      .insert({
        organization_id: ctx.organizationId,
        name: matName.trim(),
        hsn_code: matHsn.trim() || null,
        default_unit_id: resolvedUnitId,
        default_tax_rate: Number(matTax || 0),
      })
      .select("id")
      .single();
    if (err || !matRow) {
      setSaving(false);
      return setError(err?.message ?? "Failed to save material");
    }

    const pRate = Number(matPurchaseRate);
    const sRate = Number(matSellingRate);
    const today = getTodayKolkataDate();

    if (resolvedUnitId && pRate > 0) {
      const { data: pCard } = await supabase
        .from("rate_cards")
        .insert({
          organization_id: ctx.organizationId,
          rate_type: "purchase",
          name: `${matName.trim()} Purchase`,
          effective_from: today,
        })
        .select("id")
        .single();
      if (pCard) {
        await supabase.from("rate_card_items").insert({
          organization_id: ctx.organizationId,
          rate_card_id: pCard.id,
          material_id: matRow.id,
          unit_id: resolvedUnitId,
          rate: pRate,
        });
      }
    }

    if (resolvedUnitId && sRate > 0) {
      const { data: sCard } = await supabase
        .from("rate_cards")
        .insert({
          organization_id: ctx.organizationId,
          rate_type: "selling",
          name: `${matName.trim()} Selling`,
          effective_from: today,
        })
        .select("id")
        .single();
      if (sCard) {
        await supabase.from("rate_card_items").insert({
          organization_id: ctx.organizationId,
          rate_card_id: sCard.id,
          material_id: matRow.id,
          unit_id: resolvedUnitId,
          rate: sRate,
        });
      }
    }

    setSaving(false);
    setMatName("");
    setMatHsn("");
    setMatPurchaseRate("");
    setMatSellingRate("");
    setSuccess(
      pRate > 0 || sRate > 0 ? "Material and rates saved." : "Material saved."
    );
    onChanged?.();
  }

  async function handleAddParty(kind: "customer" | "supplier", e: React.FormEvent) {
    e.preventDefault();
    if (!ctx) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    const supabase = getSupabase();
    const { error: err } =
      kind === "customer"
        ? await supabase.from("customers").insert({
            organization_id: ctx.organizationId,
            name: partyName.trim(),
            gstin: partyGstin.trim() || null,
            phone: partyPhone.trim() || null,
          })
        : await supabase.from("suppliers").insert({
            organization_id: ctx.organizationId,
            name: partyName.trim(),
            gstin: partyGstin.trim() || null,
            phone: partyPhone.trim() || null,
          });
    setSaving(false);
    if (err) return setError(err.message);
    setPartyName("");
    setPartyGstin("");
    setPartyPhone("");
    setSuccess(`${kind === "customer" ? "Customer" : "Supplier"} saved.`);
    onChanged?.();
  }

  async function handleAddQuarry(e: React.FormEvent) {
    e.preventDefault();
    if (!ctx) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    const supabase = getSupabase();
    let resolvedSupplierId = quarrySupplierId || null;

    if (!resolvedSupplierId && autoCreateSupplier) {
      const { data: supData, error: supErr } = await supabase
        .from("suppliers")
        .insert({
          organization_id: ctx.organizationId,
          name: quarryName.trim(),
          phone: quarryPhone.trim() || null,
        })
        .select("id")
        .single();
      if (supErr) {
        setSaving(false);
        return setError(supErr.message);
      }
      resolvedSupplierId = supData?.id ?? null;
    }

    const { error: err } = await supabase.from("quarries").insert({
      organization_id: ctx.organizationId,
      name: quarryName.trim(),
      supplier_id: resolvedSupplierId,
      location: quarryLoc.trim() || null,
    });
    setSaving(false);
    if (err) return setError(err.message);
    setQuarryName("");
    setQuarryLoc("");
    setQuarryPhone("");
    setQuarrySupplierId("");
    setSuccess(
      autoCreateSupplier && !quarrySupplierId
        ? "Quarry & matching supplier saved."
        : "Quarry saved."
    );
    onChanged?.();
  }

  async function handleAddRateCard(e: React.FormEvent) {
    e.preventDefault();
    if (!ctx) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    const supabase = getSupabase();
    const { data: card, error: cardErr } = await supabase
      .from("rate_cards")
      .insert({
        organization_id: ctx.organizationId,
        rate_type: rcType,
        name: rcName.trim(),
        supplier_id: rcType === "purchase" ? rcPartyId || null : null,
        customer_id: rcType === "selling" ? rcPartyId || null : null,
        effective_from: getTodayKolkataDate(),
      })
      .select("id")
      .single();

    if (cardErr || !card) {
      setSaving(false);
      return setError(cardErr?.message ?? "Failed to create rate card");
    }

    const { error: itemErr } = await supabase.from("rate_card_items").insert({
      organization_id: ctx.organizationId,
      rate_card_id: card.id,
      material_id: rcMaterialId,
      unit_id: rcUnitId,
      rate: Number(rcRate),
    });
    setSaving(false);
    if (itemErr) return setError(itemErr.message);

    setRcName("");
    setRcRate("");
    setSuccess("Rate card created.");
    onChanged?.();
  }

  async function toggleMaterial(id: string, nextActive: boolean) {
    if (!ctx) return;
    const supabase = getSupabase();
    await supabase
      .from("materials")
      .update({ is_active: nextActive })
      .eq("id", id)
      .eq("organization_id", ctx.organizationId);
    onChanged?.();
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <LabelTabGroup
          activeId={tab}
          onChange={(id) => {
            setTab(id);
            setError(null);
            setSuccess(null);
          }}
          tabs={[
            { id: "materials", label: `Materials & Rates (${materials.length})` },
            { id: "customers", label: `Customers (${customers.length})` },
            { id: "quarries", label: `Quarries (${quarries.length})` },
            { id: "suppliers", label: `Suppliers (${suppliers.length})` },
          ]}
        />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search..."
          className="h-9 w-52 rounded border border-border bg-surface px-2.5 text-sm"
        />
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

      {tab === "materials" && (
        <Panel>
          <PanelHeader
            title="Materials &amp; Default Rates"
            description="Add a material with its HSN, GST %, purchase rate, and selling rate in one step"
          />
          <form onSubmit={handleAddMaterial} className="grid grid-cols-1 gap-3 border-b border-border bg-canvas p-3 sm:grid-cols-3 lg:grid-cols-7 sm:items-end">
            <div>
              <label htmlFor="mat-name" className="mb-1 block text-xs font-medium text-ink">
                Material Name *
              </label>
              <input
                id="mat-name"
                type="text"
                required
                placeholder="e.g. M-Sand"
                value={matName}
                onChange={(e) => setMatName(e.target.value)}
                className="h-10 w-full rounded border border-border bg-surface px-2.5 text-sm"
              />
            </div>
            <div>
              <label htmlFor="mat-hsn" className="mb-1 block text-xs font-medium text-ink">
                HSN Code
              </label>
              <input
                id="mat-hsn"
                type="text"
                placeholder="e.g. 2517"
                value={matHsn}
                onChange={(e) => setMatHsn(e.target.value)}
                className="h-10 w-full rounded border border-border bg-surface px-2.5 text-sm"
              />
            </div>
            <div>
              <label htmlFor="mat-unit" className="mb-1 block text-xs font-medium text-ink">
                Default Unit
              </label>
              <select
                id="mat-unit"
                value={matUnitId}
                onChange={(e) => setMatUnitId(e.target.value)}
                className="h-10 w-full rounded border border-border bg-surface px-2.5 text-sm"
              >
                <option value="">Select unit...</option>
                {units.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.code} — {u.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="mat-gst" className="mb-1 block text-xs font-medium text-ink">
                Default GST %
              </label>
              <input
                id="mat-gst"
                type="number"
                step="0.01"
                min="0"
                placeholder="5"
                value={matTax}
                onChange={(e) => setMatTax(e.target.value)}
                className="h-10 w-full rounded border border-border bg-surface px-2.5 text-sm"
              />
            </div>
            <div>
              <label htmlFor="mat-prate" className="mb-1 block text-xs font-medium text-ink">
                Purchase Rate (₹)
              </label>
              <input
                id="mat-prate"
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0"
                placeholder="Optional"
                value={matPurchaseRate}
                onChange={(e) => setMatPurchaseRate(e.target.value)}
                className="h-10 w-full rounded border border-border bg-surface px-2.5 text-sm"
              />
            </div>
            <div>
              <label htmlFor="mat-srate" className="mb-1 block text-xs font-medium text-ink">
                Selling Rate (₹)
              </label>
              <input
                id="mat-srate"
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0"
                placeholder="Optional"
                value={matSellingRate}
                onChange={(e) => setMatSellingRate(e.target.value)}
                className="h-10 w-full rounded border border-border bg-surface px-2.5 text-sm"
              />
            </div>
            <Button type="submit" size="sm" className="h-10" disabled={saving}>
              {saving ? "Saving..." : "+ Add Material"}
            </Button>
          </form>
          <div className="divide-y divide-border">
            {materials
              .filter((m) => !q || m.name.toLowerCase().includes(q))
              .map((m) => (
                <div key={m.id} className="flex items-center justify-between px-4 py-2.5 text-xs">
                  <div>
                    <div className="font-semibold text-ink">{m.name}</div>
                    <div className="text-muted">
                      HSN: {m.hsn_code ?? "—"} · GST: {m.default_tax_rate}%
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {!m.is_active && <Badge tone="neutral">Disabled</Badge>}
                    <button
                      type="button"
                      onClick={() => void toggleMaterial(m.id, !m.is_active)}
                      className="text-[11px] font-medium text-blue-700 hover:underline"
                    >
                      {m.is_active ? "Deactivate" : "Restore"}
                    </button>
                  </div>
                </div>
              ))}
          </div>
        </Panel>
      )}

      {(tab === "customers" || tab === "suppliers") && (
        <Panel>
          <PanelHeader title={tab === "customers" ? "Customers" : "Suppliers"} />
          <form
            onSubmit={(e) => handleAddParty(tab === "customers" ? "customer" : "supplier", e)}
            className="grid grid-cols-1 gap-3 border-b border-border bg-canvas p-3 sm:grid-cols-4 sm:items-end"
          >
            <div>
              <label htmlFor="party-name" className="mb-1 block text-xs font-medium text-ink">
                {tab === "customers" ? "Customer Name *" : "Supplier / Quarry Name *"}
              </label>
              <input
                id="party-name"
                type="text"
                required
                placeholder="Legal or trade name"
                value={partyName}
                onChange={(e) => setPartyName(e.target.value)}
                className="h-10 w-full rounded border border-border bg-surface px-2.5 text-sm"
              />
            </div>
            <div>
              <label htmlFor="party-gstin" className="mb-1 block text-xs font-medium text-ink">
                GSTIN
              </label>
              <input
                id="party-gstin"
                type="text"
                placeholder="e.g. 29ABCDE1234F1Z5"
                value={partyGstin}
                onChange={(e) => setPartyGstin(e.target.value)}
                className="h-10 w-full rounded border border-border bg-surface px-2.5 text-sm uppercase"
              />
            </div>
            <div>
              <label htmlFor="party-phone" className="mb-1 block text-xs font-medium text-ink">
                WhatsApp / Phone
              </label>
              <input
                id="party-phone"
                type="tel"
                inputMode="tel"
                placeholder="10-digit mobile"
                value={partyPhone}
                onChange={(e) => setPartyPhone(e.target.value)}
                className="h-10 w-full rounded border border-border bg-surface px-2.5 text-sm"
              />
            </div>
            <Button type="submit" size="sm" className="h-10" disabled={saving}>
              {saving ? "Saving..." : `+ Add ${tab === "customers" ? "Customer" : "Supplier"}`}
            </Button>
          </form>
          <div className="divide-y divide-border">
            {(tab === "customers" ? customers : suppliers)
              .filter((p) => !q || p.name.toLowerCase().includes(q))
              .map((p) => (
                <div key={p.id} className="flex items-center justify-between px-4 py-2.5 text-xs">
                  <div>
                    <div className="font-semibold text-ink">{p.name}</div>
                    <div className="text-muted">
                      GSTIN: {p.gstin ?? "—"} · Phone: {p.phone ?? "—"}
                    </div>
                  </div>
                  {!p.is_active && <Badge tone="neutral">Disabled</Badge>}
                </div>
              ))}
          </div>
        </Panel>
      )}

      {tab === "quarries" && (
        <Panel>
          <PanelHeader
            title="Quarries"
            description="By default, adding a quarry also creates a matching billing supplier automatically"
          />
          <form onSubmit={handleAddQuarry} className="space-y-3 border-b border-border bg-canvas p-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-4 sm:items-end">
              <div>
                <label htmlFor="quarry-name" className="mb-1 block text-xs font-medium text-ink">
                  Quarry Name *
                </label>
                <input
                  id="quarry-name"
                  type="text"
                  required
                  placeholder="e.g. Sri Balaji Quarry"
                  value={quarryName}
                  onChange={(e) => setQuarryName(e.target.value)}
                  className="h-10 w-full rounded border border-border bg-surface px-2.5 text-sm"
                />
              </div>
              <div>
                <label htmlFor="quarry-loc" className="mb-1 block text-xs font-medium text-ink">
                  Location
                </label>
                <input
                  id="quarry-loc"
                  type="text"
                  placeholder="District / Taluk"
                  value={quarryLoc}
                  onChange={(e) => setQuarryLoc(e.target.value)}
                  className="h-10 w-full rounded border border-border bg-surface px-2.5 text-sm"
                />
              </div>
              <div>
                <label htmlFor="quarry-phone" className="mb-1 block text-xs font-medium text-ink">
                  Phone / WhatsApp
                </label>
                <input
                  id="quarry-phone"
                  type="tel"
                  inputMode="tel"
                  placeholder="10-digit mobile"
                  value={quarryPhone}
                  onChange={(e) => setQuarryPhone(e.target.value)}
                  className="h-10 w-full rounded border border-border bg-surface px-2.5 text-sm"
                />
              </div>
              <Button type="submit" size="sm" className="h-10" disabled={saving}>
                {saving ? "Saving..." : "+ Add Quarry"}
              </Button>
            </div>
            <div className="flex flex-wrap items-center gap-4 text-xs">
              <label className="flex items-center gap-2 text-ink">
                <input
                  type="checkbox"
                  checked={autoCreateSupplier && !quarrySupplierId}
                  disabled={Boolean(quarrySupplierId)}
                  onChange={(e) => setAutoCreateSupplier(e.target.checked)}
                />
                <span>Use quarry name as supplier automatically (recommended)</span>
              </label>
              <div className="flex items-center gap-2">
                <span className="text-muted">or link existing supplier:</span>
                <select
                  id="quarry-sup"
                  value={quarrySupplierId}
                  onChange={(e) => setQuarrySupplierId(e.target.value)}
                  className="h-8 rounded border border-border bg-surface px-2 text-xs"
                >
                  <option value="">Auto-create from quarry</option>
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </form>
          <div className="divide-y divide-border">
            {quarries
              .filter((qr) => !q || qr.name.toLowerCase().includes(q))
              .map((qr) => (
                <div key={qr.id} className="flex items-center justify-between px-4 py-2.5 text-xs">
                  <div>
                    <div className="font-semibold text-ink">{qr.name}</div>
                    <div className="text-muted">{qr.location ?? "—"}</div>
                  </div>
                  {!qr.is_active && <Badge tone="neutral">Disabled</Badge>}
                </div>
              ))}
          </div>
        </Panel>
      )}

      {tab === "materials" && (
        <Panel>
          <PanelHeader
            title="Rate Cards &amp; Party Overrides"
            description="Default and customer/quarry-specific purchase and selling rates"
          />
          <form onSubmit={handleAddRateCard} className="grid grid-cols-1 gap-3 border-b border-border bg-canvas p-3 sm:grid-cols-6 sm:items-end">
            <div>
              <label htmlFor="rc-type" className="mb-1 block text-xs font-medium text-ink">
                Rate Type
              </label>
              <select
                id="rc-type"
                value={rcType}
                onChange={(e) => {
                  setRcType(e.target.value as "purchase" | "selling");
                  setRcPartyId("");
                }}
                className="h-10 w-full rounded border border-border bg-surface px-2.5 text-sm"
              >
                <option value="selling">Selling Rate</option>
                <option value="purchase">Purchase Rate</option>
              </select>
            </div>
            <div>
              <label htmlFor="rc-name" className="mb-1 block text-xs font-medium text-ink">
                Card Name *
              </label>
              <input
                id="rc-name"
                type="text"
                required
                placeholder="e.g. Standard 2026"
                value={rcName}
                onChange={(e) => setRcName(e.target.value)}
                className="h-10 w-full rounded border border-border bg-surface px-2.5 text-sm"
              />
            </div>
            <div>
              <label htmlFor="rc-party" className="mb-1 block text-xs font-medium text-ink">
                {rcType === "selling" ? "Customer Scope" : "Supplier Scope"}
              </label>
              <select
                id="rc-party"
                value={rcPartyId}
                onChange={(e) => setRcPartyId(e.target.value)}
                className="h-10 w-full rounded border border-border bg-surface px-2.5 text-sm"
              >
                <option value="">All {rcType === "selling" ? "Customers" : "Suppliers"}</option>
                {(rcType === "selling" ? customers : suppliers).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="rc-mat" className="mb-1 block text-xs font-medium text-ink">
                Material *
              </label>
              <select
                id="rc-mat"
                required
                value={rcMaterialId}
                onChange={(e) => setRcMaterialId(e.target.value)}
                className="h-10 w-full rounded border border-border bg-surface px-2.5 text-sm"
              >
                <option value="">Select Material...</option>
                {materials.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex gap-1.5">
              <div className="w-24">
                <label htmlFor="rc-unit" className="mb-1 block text-xs font-medium text-ink">
                  Unit
                </label>
                <select
                  id="rc-unit"
                  required
                  value={rcUnitId}
                  onChange={(e) => setRcUnitId(e.target.value)}
                  className="h-10 w-full rounded border border-border bg-surface px-2 text-sm"
                >
                  {units.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.code}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex-1">
                <label htmlFor="rc-rate" className="mb-1 block text-xs font-medium text-ink">
                  Rate *
                </label>
                <input
                  id="rc-rate"
                  type="number"
                  inputMode="decimal"
                  step="0.01"
                  min="1"
                  required
                  placeholder="0.00"
                  value={rcRate}
                  onChange={(e) => setRcRate(e.target.value)}
                  className="h-10 w-full rounded border border-border bg-surface px-2 text-sm"
                />
              </div>
            </div>
            <Button type="submit" size="sm" className="h-10" disabled={saving}>
              {saving ? "Saving..." : "+ Add Rate"}
            </Button>
          </form>
          <div className="divide-y divide-border">
            {rateCards.map((rc) => (
              <div key={rc.id} className="flex items-center justify-between px-4 py-2.5 text-xs">
                <div>
                  <div className="font-semibold text-ink">
                    {rc.name} ({rc.rate_type})
                  </div>
                  <div className="text-muted">
                    {rc.rate_card_items
                      .map((i) => `${i.materials?.name ?? "Material"}: ${formatCurrency(i.rate, currencyCode)}/${i.units?.code ?? ""}`)
                      .join(", ")}
                  </div>
                </div>
                <span className="text-muted">From {rc.effective_from}</span>
              </div>
            ))}
          </div>
        </Panel>
      )}
    </div>
  );
}
