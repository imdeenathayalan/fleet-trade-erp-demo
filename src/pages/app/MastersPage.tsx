import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "@/context/auth-context";
import { getSupabase } from "@/lib/supabase/browser";
import { MastersManager } from "@/components/settings/masters-manager";

interface MastersState {
  materials: {
    id: string;
    name: string;
    hsn_code: string | null;
    default_unit_id: string | null;
    default_tax_rate: number;
    is_active: boolean;
  }[];
  customers: {
    id: string;
    name: string;
    gstin: string | null;
    phone: string | null;
    is_active: boolean;
  }[];
  suppliers: {
    id: string;
    name: string;
    gstin: string | null;
    phone: string | null;
    is_active: boolean;
  }[];
  quarries: {
    id: string;
    name: string;
    location: string | null;
    is_active: boolean;
  }[];
  units: { id: string; code: string; name: string }[];
  rateCards: {
    id: string;
    rate_type: string;
    name: string;
    effective_from: string;
    rate_card_items: {
      rate: number;
      materials: { name: string } | null;
      units: { code: string } | null;
    }[];
  }[];
}

export default function MastersPage() {
  const { ctx } = useAuth();
  const [data, setData] = useState<MastersState | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!ctx) return;
    setLoading(true);
    setError(null);
    try {
      const supabase = getSupabase();
      const [matRes, custRes, supRes, qryRes, unitRes, rcRes, rcItemsRes] = await Promise.all([
        supabase
          .from("materials")
          .select("id, name, hsn_code, default_unit_id, default_tax_rate, is_active")
          .eq("organization_id", ctx.organizationId)
          .order("name"),
        supabase
          .from("customers")
          .select("id, name, gstin, phone, is_active")
          .eq("organization_id", ctx.organizationId)
          .order("name"),
        supabase
          .from("suppliers")
          .select("id, name, gstin, phone, is_active")
          .eq("organization_id", ctx.organizationId)
          .order("name"),
        supabase
          .from("quarries")
          .select("id, name, location, is_active")
          .eq("organization_id", ctx.organizationId)
          .order("name"),
        supabase
          .from("units")
          .select("id, code, name")
          .eq("organization_id", ctx.organizationId)
          .order("code"),
        supabase
          .from("rate_cards")
          .select("id, rate_type, name, effective_from")
          .eq("organization_id", ctx.organizationId)
          .order("effective_from", { ascending: false })
          .limit(50),
        supabase
          .from("rate_card_items")
          .select("rate_card_id, material_id, unit_id, rate")
          .eq("organization_id", ctx.organizationId)
          .limit(200),
      ]);

      if (matRes.error) throw matRes.error;
      if (custRes.error) throw custRes.error;
      if (supRes.error) throw supRes.error;
      if (qryRes.error) throw qryRes.error;
      if (unitRes.error) throw unitRes.error;
      if (rcRes.error) throw rcRes.error;
      if (rcItemsRes.error) throw rcItemsRes.error;

      const matMap = new Map((matRes.data ?? []).map((m) => [m.id, m.name]));
      const unitMap = new Map((unitRes.data ?? []).map((u) => [u.id, u.code]));
      const itemsByCard = new Map<
        string,
        { rate: number; materials: { name: string } | null; units: { code: string } | null }[]
      >();

      for (const item of rcItemsRes.data ?? []) {
        const list = itemsByCard.get(item.rate_card_id) ?? [];
        const matName = matMap.get(item.material_id);
        const unitCode = unitMap.get(item.unit_id);
        list.push({
          rate: Number(item.rate ?? 0),
          materials: matName ? { name: matName } : null,
          units: unitCode ? { code: unitCode } : null,
        });
        itemsByCard.set(item.rate_card_id, list);
      }

      setData({
        materials: (matRes.data ?? []).map((m) => ({
          ...m,
          default_tax_rate: Number(m.default_tax_rate ?? 0),
        })),
        customers: custRes.data ?? [],
        suppliers: supRes.data ?? [],
        quarries: qryRes.data ?? [],
        units: unitRes.data ?? [],
        rateCards: (rcRes.data ?? []).map((rc) => ({
          id: rc.id,
          rate_type: rc.rate_type,
          name: rc.name,
          effective_from: rc.effective_from,
          rate_card_items: itemsByCard.get(rc.id) ?? [],
        })),
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load masters");
    } finally {
      setLoading(false);
    }
  }, [ctx]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!ctx) return null;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-ink">Operational Masters</h1>
          <p className="text-xs text-muted">
            Manage materials, customers, suppliers, quarries, units, and rate cards
          </p>
        </div>
        <Link
          to="/settings"
          className="inline-flex h-9 items-center rounded-md border border-border bg-white px-3 text-xs font-medium text-ink hover:bg-canvas"
        >
          Back to Settings
        </Link>
      </div>

      {error && (
        <div className="rounded-md border border-danger-border bg-danger-bg px-3 py-2 text-xs text-danger-text">
          {error}
        </div>
      )}

      {loading && !data ? (
        <div className="h-64 animate-pulse rounded-md border border-border bg-white" />
      ) : data ? (
        <MastersManager
          materials={data.materials}
          customers={data.customers}
          suppliers={data.suppliers}
          quarries={data.quarries}
          units={data.units}
          rateCards={data.rateCards}
          currencyCode={ctx.currencyCode}
          onChanged={() => void load()}
        />
      ) : null}
    </div>
  );
}
