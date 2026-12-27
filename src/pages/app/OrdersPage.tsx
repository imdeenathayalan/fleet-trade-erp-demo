import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/context/auth-context";
import { getSupabase } from "@/lib/supabase/browser";
import { getFinancialYearLabel, getTodayKolkataDate } from "@/lib/dal/context";
import { Panel, PanelHeader } from "@/components/ui/card";
import { Badge, statusTone } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { NewTripButton } from "@/components/operations/new-trip-modal";
import { formatDate } from "@/lib/utils";

export default function OrdersPage() {
  const { ctx } = useAuth();
  const [orders, setOrders] = useState<
    { id: string; order_number: string; order_date: string; status: string; customers: { name: string } | null }[]
  >([]);
  const [customers, setCustomers] = useState<{ id: string; name: string }[]>([]);
  const [customerId, setCustomerId] = useState("");
  const [orderDate, setOrderDate] = useState(getTodayKolkataDate());
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    if (!ctx) return;
    const supabase = getSupabase();
    const [ordRes, custRes] = await Promise.all([
      supabase
        .from("orders")
        .select("id, order_number, order_date, status, customer_id")
        .eq("organization_id", ctx.organizationId)
        .order("order_date", { ascending: false })
        .limit(50),
      supabase
        .from("customers")
        .select("id, name")
        .eq("organization_id", ctx.organizationId)
        .eq("is_active", true)
        .order("name"),
    ]);
    const custMap = new Map((custRes.data ?? []).map((c) => [c.id, { name: c.name }]));
    setOrders(
      (ordRes.data ?? []).map((o) => ({
        ...o,
        customers: custMap.get(o.customer_id) ?? null,
      })) as never,
    );
    setCustomers(custRes.data ?? []);
  }, [ctx]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!ctx || !customerId) return;
    setSaving(true);
    const supabase = getSupabase();
    const fy = getFinancialYearLabel(new Date(orderDate));
    const orderNumber = `ORD-${fy}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
    await supabase.from("orders").insert({
      organization_id: ctx.organizationId,
      branch_id: ctx.branchId,
      order_number: orderNumber,
      customer_id: customerId,
      order_date: orderDate,
      status: "open",
      notes: notes || null,
      created_by: ctx.userId,
    });
    setNotes("");
    setSaving(false);
    void load();
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold text-ink">Customer Orders</h1>
          <p className="text-xs text-muted">Create orders and dispatch trips against them.</p>
        </div>
        <NewTripButton label="New Trip from Order" />
      </div>

      <Panel>
        <PanelHeader title="Create Order" />
        <form onSubmit={handleCreate} className="grid grid-cols-1 gap-2.5 p-4 sm:grid-cols-4">
          <select
            required
            value={customerId}
            onChange={(e) => setCustomerId(e.target.value)}
            className="h-9 rounded border border-border bg-surface px-2.5 text-sm"
          >
            <option value="">Select Customer *</option>
            {customers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <input
            type="date"
            required
            value={orderDate}
            onChange={(e) => setOrderDate(e.target.value)}
            className="h-9 rounded border border-border px-2.5 text-sm"
          />
          <input
            type="text"
            placeholder="Order notes / PO #"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="h-9 rounded border border-border px-2.5 text-sm"
          />
          <Button type="submit" size="sm" disabled={saving}>
            {saving ? "Saving..." : "+ Create Order"}
          </Button>
        </form>
      </Panel>

      <Panel>
        <PanelHeader title="Active & Recent Orders" />
        <div className="divide-y divide-border">
          {orders.length === 0 ? (
            <div className="p-6 text-center text-xs text-muted">No orders recorded yet.</div>
          ) : (
            orders.map((order) => (
              <div key={order.id} className="flex items-center justify-between px-4 py-3 text-xs">
                <div>
                  <div className="font-mono font-semibold text-ink">{order.order_number}</div>
                  <div className="text-muted">
                    {order.customers?.name ?? "Customer"} · {formatDate(order.order_date)}
                  </div>
                </div>
                <Badge tone={statusTone(order.status)}>{order.status}</Badge>
              </div>
            ))
          )}
        </div>
      </Panel>
    </div>
  );
}
