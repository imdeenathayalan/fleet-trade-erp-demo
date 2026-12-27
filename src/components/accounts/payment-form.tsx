import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Panel, PanelHeader } from "@/components/ui/card";
import { useAuth } from "@/context/auth-context";
import { getSupabase } from "@/lib/supabase/browser";
import { getTodayKolkataDate } from "@/lib/dal/context";

export function PaymentForm({
  customers,
  suppliers,
  openInvoices,
  onChanged,
}: {
  customers: { id: string; name: string }[];
  suppliers: { id: string; name: string }[];
  openInvoices: { id: string; invoice_number: string; customer_id: string; balance_amount: number }[];
  onChanged?: () => void;
}) {
  const { ctx } = useAuth();
  const [open, setOpen] = useState(false);
  const [direction, setDirection] = useState<"incoming" | "outgoing">("incoming");
  const [partyId, setPartyId] = useState("");
  const [paymentDate, setPaymentDate] = useState(getTodayKolkataDate());
  const [paymentMode, setPaymentMode] = useState<"bank_transfer" | "upi" | "cheque" | "cash">("bank_transfer");
  const [amount, setAmount] = useState("");
  const [reference, setReference] = useState("");
  const [isAdvance, setIsAdvance] = useState(false);
  const [invoiceId, setInvoiceId] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const partyInvoices =
    direction === "incoming" && partyId
      ? openInvoices.filter((inv) => inv.customer_id === partyId && inv.balance_amount > 0)
      : [];

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!ctx) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    const supabase = getSupabase();
    const amt = Number(amount);

    const { error: err } = await supabase.rpc("record_and_allocate_payment", {
      p_org_id: ctx.organizationId,
      p_direction: direction,
      p_party_type: direction === "incoming" ? "customer" : "supplier",
      p_customer_id: direction === "incoming" ? partyId : null,
      p_supplier_id: direction === "outgoing" ? partyId : null,
      p_payment_date: paymentDate,
      p_payment_mode: paymentMode,
      p_reference_number: reference || null,
      p_amount: amt,
      p_is_advance: isAdvance,
      p_idempotency_key: crypto.randomUUID(),
      p_allocations:
        !isAdvance && direction === "incoming" && invoiceId
          ? [{ sales_invoice_id: invoiceId, amount: amt }]
          : [],
    });

    setSaving(false);
    if (err) {
      setError(err.message);
      return;
    }

    setAmount("");
    setReference("");
    setInvoiceId("");
    setOpen(false);
    setSuccess("Payment recorded.");
    onChanged?.();
  }

  return (
    <div className="space-y-3">
      <Button size="sm" onClick={() => setOpen((v) => !v)}>
        {open ? "Close Payment Form" : "+ Record Payment / Advance"}
      </Button>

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

      {open && (
        <Panel>
          <PanelHeader title="Record Payment or Advance" />
          <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-3 sm:items-end">
            <div>
              <label htmlFor="pay-dir" className="mb-1 block text-xs font-medium text-ink">
                Payment Direction
              </label>
              <select
                id="pay-dir"
                value={direction}
                onChange={(e) => {
                  setDirection(e.target.value as "incoming" | "outgoing");
                  setPartyId("");
                  setInvoiceId("");
                }}
                className="h-10 w-full rounded border border-border bg-surface px-2.5 text-sm"
              >
                <option value="incoming">Incoming (Customer Receipt)</option>
                <option value="outgoing">Outgoing (Supplier Payment)</option>
              </select>
            </div>

            <div>
              <label htmlFor="pay-party" className="mb-1 block text-xs font-medium text-ink">
                {direction === "incoming" ? "Customer *" : "Supplier *"}
              </label>
              <select
                id="pay-party"
                required
                value={partyId}
                onChange={(e) => {
                  setPartyId(e.target.value);
                  setInvoiceId("");
                }}
                className="h-10 w-full rounded border border-border bg-surface px-2.5 text-sm"
              >
                <option value="">Select {direction === "incoming" ? "Customer" : "Supplier"}...</option>
                {(direction === "incoming" ? customers : suppliers).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="pay-date" className="mb-1 block text-xs font-medium text-ink">
                Payment Date *
              </label>
              <input
                id="pay-date"
                type="date"
                required
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
                className="h-10 w-full rounded border border-border px-2.5 text-sm"
              />
            </div>

            <div>
              <label htmlFor="pay-mode" className="mb-1 block text-xs font-medium text-ink">
                Payment Mode
              </label>
              <select
                id="pay-mode"
                value={paymentMode}
                onChange={(e) =>
                  setPaymentMode(e.target.value as "bank_transfer" | "upi" | "cheque" | "cash")
                }
                className="h-10 w-full rounded border border-border bg-surface px-2.5 text-sm"
              >
                <option value="bank_transfer">Bank Transfer / NEFT</option>
                <option value="upi">UPI</option>
                <option value="cheque">Cheque</option>
                <option value="cash">Cash</option>
              </select>
            </div>

            <div>
              <label htmlFor="pay-amt" className="mb-1 block text-xs font-medium text-ink">
                Amount *
              </label>
              <input
                id="pay-amt"
                type="number"
                inputMode="decimal"
                step="0.01"
                min="1"
                required
                placeholder="0.00"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="h-10 w-full rounded border border-border px-2.5 text-sm"
              />
            </div>

            <div>
              <label htmlFor="pay-ref" className="mb-1 block text-xs font-medium text-ink">
                UTR / Reference #
              </label>
              <input
                id="pay-ref"
                type="text"
                placeholder="Optional transaction ref"
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                className="h-10 w-full rounded border border-border px-2.5 text-sm"
              />
            </div>

            <label className="flex h-10 items-center gap-2 text-xs font-medium text-ink">
              <input
                type="checkbox"
                checked={isAdvance}
                onChange={(e) => setIsAdvance(e.target.checked)}
              />
              <span>Record as Advance</span>
            </label>

            {!isAdvance && partyInvoices.length > 0 && (
              <div>
                <label htmlFor="pay-inv" className="mb-1 block text-xs font-medium text-ink">
                  Allocate to Invoice (Optional)
                </label>
                <select
                  id="pay-inv"
                  value={invoiceId}
                  onChange={(e) => setInvoiceId(e.target.value)}
                  className="h-10 w-full rounded border border-border bg-surface px-2.5 text-sm"
                >
                  <option value="">Unallocated</option>
                  {partyInvoices.map((inv) => (
                    <option key={inv.id} value={inv.id}>
                      {inv.invoice_number} (Bal: {inv.balance_amount})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="flex items-center gap-2">
              <Button type="submit" size="sm" className="h-10" disabled={saving}>
                {saving ? "Saving..." : "Record Payment"}
              </Button>
            </div>
          </form>
        </Panel>
      )}
    </div>
  );
}
