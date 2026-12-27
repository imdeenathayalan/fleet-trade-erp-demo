import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/context/auth-context";
import { getSupabase } from "@/lib/supabase/browser";
import { Panel, PanelHeader } from "@/components/ui/card";
import { Badge, statusTone } from "@/components/ui/badge";
import { PaymentForm } from "@/components/accounts/payment-form";
import { formatCurrency, formatDate } from "@/lib/utils";

export default function PaymentsPage() {
  const { ctx } = useAuth();
  const [customers, setCustomers] = useState<{ id: string; name: string }[]>([]);
  const [suppliers, setSuppliers] = useState<{ id: string; name: string }[]>([]);
  const [openInvoices, setOpenInvoices] = useState<
    { id: string; invoice_number: string; customer_id: string; balance_amount: number }[]
  >([]);
  const [payments, setPayments] = useState<
    {
      id: string;
      payment_number: string;
      direction: string;
      party_type: string;
      payment_mode: string;
      payment_date: string;
      amount: number;
      unallocated_amount: number;
      customers: { name: string } | null;
      suppliers: { name: string } | null;
    }[]
  >([]);
  const [advances, setAdvances] = useState<
    {
      id: string;
      party_type: string;
      original_amount: number;
      remaining_amount: number;
      status: string;
      customers: { name: string } | null;
      suppliers: { name: string } | null;
    }[]
  >([]);

  const load = useCallback(async () => {
    if (!ctx) return;
    const supabase = getSupabase();
    const orgId = ctx.organizationId;
    const [custRes, supRes, invRes, payRes, advRes] = await Promise.all([
      supabase.from("customers").select("id, name").eq("organization_id", orgId).eq("is_active", true).order("name"),
      supabase.from("suppliers").select("id, name").eq("organization_id", orgId).eq("is_active", true).order("name"),
      supabase.from("sales_invoices").select("id, invoice_number, customer_id, balance_amount").eq("organization_id", orgId).eq("document_status", "posted").gt("balance_amount", 0),
      supabase.from("payments").select("id, payment_number, direction, party_type, customer_id, supplier_id, payment_mode, payment_date, amount, unallocated_amount").eq("organization_id", orgId).order("payment_date", { ascending: false }).limit(80),
      supabase.from("advances").select("id, party_type, customer_id, supplier_id, original_amount, remaining_amount, status").eq("organization_id", orgId).order("created_at", { ascending: false }).limit(40),
    ]);
    const custMap = new Map((custRes.data ?? []).map((c) => [c.id, { name: c.name }]));
    const supMap = new Map((supRes.data ?? []).map((s) => [s.id, { name: s.name }]));
    setCustomers(custRes.data ?? []);
    setSuppliers(supRes.data ?? []);
    setOpenInvoices(invRes.data ?? []);
    setPayments(
      (payRes.data ?? []).map((p) => ({
        ...p,
        customers: p.customer_id ? custMap.get(p.customer_id) ?? null : null,
        suppliers: p.supplier_id ? supMap.get(p.supplier_id) ?? null : null,
      })) as never,
    );
    setAdvances(
      (advRes.data ?? []).map((a) => ({
        ...a,
        customers: a.customer_id ? custMap.get(a.customer_id) ?? null : null,
        suppliers: a.supplier_id ? supMap.get(a.supplier_id) ?? null : null,
      })) as never,
    );
  }, [ctx]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-lg font-semibold text-ink">Payments &amp; Advances</h1>
        <p className="text-xs text-muted">Customer receipts, supplier payments, and advances</p>
      </div>

      <PaymentForm
        customers={customers}
        suppliers={suppliers}
        openInvoices={openInvoices}
        onChanged={() => void load()}
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Panel>
          <PanelHeader title="Payments Ledger" />
          <div className="divide-y divide-border">
            {payments.length === 0 ? (
              <div className="p-6 text-center text-xs text-muted">No payments recorded yet.</div>
            ) : (
              payments.map((p) => (
                <div key={p.id} className="flex items-center justify-between px-4 py-2.5 text-xs">
                  <div>
                    <div className="font-mono font-semibold text-ink">
                      {p.payment_number} · {p.customers?.name ?? p.suppliers?.name ?? p.party_type}
                    </div>
                    <div className="text-muted">
                      {p.direction} · {p.payment_mode} · {formatDate(p.payment_date)}
                    </div>
                  </div>
                  <div className="text-right tabular-nums">
                    <div className="font-medium text-ink">{formatCurrency(p.amount, ctx?.currencyCode)}</div>
                    <div className="text-[11px] text-muted">
                      Unallocated: {formatCurrency(p.unallocated_amount, ctx?.currencyCode)}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </Panel>

        <Panel>
          <PanelHeader title="Open &amp; Adjusted Advances" />
          <div className="divide-y divide-border">
            {advances.length === 0 ? (
              <div className="p-6 text-center text-xs text-muted">No advances recorded.</div>
            ) : (
              advances.map((a) => (
                <div key={a.id} className="flex items-center justify-between px-4 py-2.5 text-xs">
                  <div>
                    <div className="font-medium text-ink">
                      {a.customers?.name ?? a.suppliers?.name ?? a.party_type}
                    </div>
                    <div className="text-muted">
                      Original: {formatCurrency(a.original_amount, ctx?.currencyCode)}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge tone={statusTone(a.status)}>{a.status}</Badge>
                    <span className="font-medium tabular-nums">
                      Rem: {formatCurrency(a.remaining_amount, ctx?.currencyCode)}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        </Panel>
      </div>
    </div>
  );
}
