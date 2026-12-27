import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Panel, PanelHeader } from "@/components/ui/card";
import { useAuth } from "@/context/auth-context";
import { getSupabase } from "@/lib/supabase/browser";
import { getFinancialYearLabel, getTodayKolkataDate } from "@/lib/dal/context";
import { uploadTenantDocument } from "@/lib/storage-upload";

export function ExpenseForm({
  trips,
  onChanged,
}: {
  trips: { id: string; trip_number: string }[];
  onChanged?: () => void;
}) {
  const { ctx } = useAuth();
  const [open, setOpen] = useState(false);
  const [scope, setScope] = useState<"trip" | "general">("trip");
  const [tripId, setTripId] = useState("");
  const [category, setCategory] = useState("Fuel");
  const [expenseDate, setExpenseDate] = useState(getTodayKolkataDate());
  const [vendorName, setVendorName] = useState("");
  const [amount, setAmount] = useState("");
  const [notes, setNotes] = useState("");
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!ctx) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    const supabase = getSupabase();
    const fy = getFinancialYearLabel(new Date(expenseDate));
    const billNumber = `EXP-${fy}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;

    let receiptPath: string | null = null;
    if (receiptFile) {
      const uploaded = await uploadTenantDocument({
        bucket: "expense-receipts",
        organizationId: ctx.organizationId,
        folder: billNumber,
        file: receiptFile,
      });
      if (uploaded.error) {
        setSaving(false);
        setError(uploaded.error);
        return;
      }
      receiptPath = uploaded.path;
    }

    const { error: err } = await supabase.from("expense_bills").insert({
      organization_id: ctx.organizationId,
      branch_id: ctx.branchId,
      bill_number: billNumber,
      expense_scope: scope,
      trip_id: scope === "trip" && tripId ? tripId : null,
      category,
      expense_date: expenseDate,
      vendor_name: vendorName || null,
      amount: Number(amount),
      receipt_storage_path: receiptPath,
      idempotency_key: crypto.randomUUID(),
      submitted_by: ctx.userId,
      notes: notes || null,
    });

    setSaving(false);
    if (err) {
      setError(err.message);
      return;
    }

    setAmount("");
    setVendorName("");
    setNotes("");
    setReceiptFile(null);
    setOpen(false);
    setSuccess("Expense submitted for approval.");
    onChanged?.();
  }

  return (
    <div className="space-y-3">
      <Button size="sm" onClick={() => setOpen((v) => !v)}>
        {open ? "Close Expense Form" : "+ Submit Expense"}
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
          <PanelHeader title="Submit Expense Bill" />
          <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-3 sm:items-end">
            <div>
              <label htmlFor="exp-scope" className="mb-1 block text-xs font-medium text-ink">
                Expense Scope
              </label>
              <select
                id="exp-scope"
                value={scope}
                onChange={(e) => setScope(e.target.value as "trip" | "general")}
                className="h-10 w-full rounded border border-border bg-surface px-2.5 text-sm"
              >
                <option value="trip">Trip Expense</option>
                <option value="general">General Business Overhead</option>
              </select>
            </div>

            {scope === "trip" && (
              <div>
                <label htmlFor="exp-trip" className="mb-1 block text-xs font-medium text-ink">
                  Linked Trip
                </label>
                <select
                  id="exp-trip"
                  value={tripId}
                  onChange={(e) => setTripId(e.target.value)}
                  className="h-10 w-full rounded border border-border bg-surface px-2.5 text-sm"
                >
                  <option value="">Select Trip...</option>
                  {trips.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.trip_number}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label htmlFor="exp-cat" className="mb-1 block text-xs font-medium text-ink">
                Category *
              </label>
              <input
                id="exp-cat"
                type="text"
                required
                placeholder="Fuel, Toll, Rent..."
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="h-10 w-full rounded border border-border px-2.5 text-sm"
              />
            </div>

            <div>
              <label htmlFor="exp-date" className="mb-1 block text-xs font-medium text-ink">
                Expense Date *
              </label>
              <input
                id="exp-date"
                type="date"
                required
                value={expenseDate}
                onChange={(e) => setExpenseDate(e.target.value)}
                className="h-10 w-full rounded border border-border px-2.5 text-sm"
              />
            </div>

            <div>
              <label htmlFor="exp-amt" className="mb-1 block text-xs font-medium text-ink">
                Amount *
              </label>
              <input
                id="exp-amt"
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
              <label htmlFor="exp-vendor" className="mb-1 block text-xs font-medium text-ink">
                Vendor / Station
              </label>
              <input
                id="exp-vendor"
                type="text"
                placeholder="Optional vendor name"
                value={vendorName}
                onChange={(e) => setVendorName(e.target.value)}
                className="h-10 w-full rounded border border-border px-2.5 text-sm"
              />
            </div>

            <div>
              <label htmlFor="exp-notes" className="mb-1 block text-xs font-medium text-ink">
                Notes
              </label>
              <input
                id="exp-notes"
                type="text"
                placeholder="Receipt details or remarks"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="h-10 w-full rounded border border-border px-2.5 text-sm"
              />
            </div>

            <div>
              <label htmlFor="exp-receipt" className="mb-1 block text-xs font-medium text-ink">
                Receipt (Photo / PDF)
              </label>
              <input
                id="exp-receipt"
                type="file"
                accept="image/jpeg,image/png,image/webp,application/pdf"
                onChange={(e) => setReceiptFile(e.target.files?.[0] ?? null)}
                className="h-10 w-full rounded border border-border bg-white px-2 py-1.5 text-xs"
              />
            </div>

            <div className="flex items-center gap-2">
              <Button type="submit" size="sm" className="h-10" disabled={saving}>
                {saving ? "Submitting..." : "Submit"}
              </Button>
            </div>
          </form>
        </Panel>
      )}
    </div>
  );
}
