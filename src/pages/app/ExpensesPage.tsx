import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/context/auth-context";
import { getSupabase } from "@/lib/supabase/browser";
import { Panel, PanelHeader } from "@/components/ui/card";
import { Badge, statusTone } from "@/components/ui/badge";
import { ExpenseForm } from "@/components/accounts/expense-form";
import { formatCurrency, formatDate } from "@/lib/utils";

export default function ExpensesPage() {
  const { ctx, can } = useAuth();
  const canApprove = can("accounts.expenses.approve");
  const [bills, setBills] = useState<
    {
      id: string;
      bill_number: string;
      expense_scope: string;
      category: string;
      expense_date: string;
      total_amount: number;
      approval_status: string;
      trips: { trip_number: string } | null;
    }[]
  >([]);
  const [trips, setTrips] = useState<{ id: string; trip_number: string }[]>([]);

  const load = useCallback(async () => {
    if (!ctx) return;
    const supabase = getSupabase();
    const [bRes, tRes] = await Promise.all([
      supabase
        .from("expense_bills")
        .select("id, bill_number, expense_scope, category, expense_date, total_amount, approval_status, trips(trip_number)")
        .eq("organization_id", ctx.organizationId)
        .order("expense_date", { ascending: false })
        .limit(80),
      supabase
        .from("trips")
        .select("id, trip_number")
        .eq("organization_id", ctx.organizationId)
        .order("trip_date", { ascending: false })
        .limit(50),
    ]);
    setBills((bRes.data ?? []) as never);
    setTrips(tRes.data ?? []);
  }, [ctx]);

  useEffect(() => {
    void load();
  }, [load]);

  async function reviewExpense(id: string, decision: "approved" | "rejected") {
    if (!ctx) return;
    const supabase = getSupabase();
    await supabase
      .from("expense_bills")
      .update({
        approval_status: decision,
        approved_by: ctx.userId,
        approved_at: new Date().toISOString(),
        rejection_reason: decision === "rejected" ? "Rejected by accounts" : null,
      })
      .eq("id", id)
      .eq("organization_id", ctx.organizationId);
    void load();
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-lg font-semibold text-ink">Expense Bills</h1>
        <p className="text-xs text-muted">Trip expenses and general business overhead</p>
      </div>

      <ExpenseForm trips={trips} onChanged={() => void load()} />

      <Panel>
        <PanelHeader title="All Expense Bills" />
        <div className="divide-y divide-border">
          {bills.length === 0 ? (
            <div className="p-6 text-center text-xs text-muted">No expense bills recorded.</div>
          ) : (
            bills.map((b) => (
              <div key={b.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs">
                <div>
                  <div className="font-mono font-semibold text-ink">
                    {b.bill_number} · {b.category}
                  </div>
                  <div className="text-muted">
                    Scope: {b.expense_scope}
                    {b.trips ? ` (${b.trips.trip_number})` : ""} · {formatDate(b.expense_date)}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Badge tone={statusTone(b.approval_status)}>{b.approval_status}</Badge>
                  <span className="font-medium tabular-nums">
                    {formatCurrency(b.total_amount, ctx?.currencyCode)}
                  </span>
                  {canApprove && b.approval_status === "pending" && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => void reviewExpense(b.id, "approved")}
                        className="rounded border border-[#C5DED4] bg-[#E8F2EE] px-2 py-0.5 text-[11px] font-medium text-[#1B5E4A]"
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => void reviewExpense(b.id, "rejected")}
                        className="rounded border border-[#E6C7C3] bg-[#F7EAE8] px-2 py-0.5 text-[11px] font-medium text-[#8A2C23]"
                      >
                        Reject
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </Panel>
    </div>
  );
}
