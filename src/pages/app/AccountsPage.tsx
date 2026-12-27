import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "@/context/auth-context";
import { getSupabase } from "@/lib/supabase/browser";
import { Panel, PanelHeader, StatMetric } from "@/components/ui/card";
import { Badge, statusTone } from "@/components/ui/badge";
import { ErrorRetry, NoPermissionState, PageSkeleton } from "@/components/ui/page-states";
import { ConsolidatedInvoiceBuilder } from "@/components/accounts/consolidated-invoice-builder";
import { PurchaseInvoiceBuilder } from "@/components/accounts/purchase-invoice-builder";
import {
  InvoiceShareModal,
  type ShareableInvoice,
} from "@/components/accounts/invoice-share-modal";
import { WhatsAppIcon } from "@/components/icons/inaivo-icons";
import { formatCurrency, formatDate } from "@/lib/utils";

interface SalesInvoiceRow {
  id: string;
  invoice_number: string;
  invoice_date: string;
  due_date: string | null;
  subtotal: number;
  tax_amount: number;
  total_amount: number;
  paid_amount: number;
  balance_amount: number;
  document_status: string;
  payment_status: string;
  customers: { id: string; name: string; phone: string | null; gstin: string | null } | null;
}

interface PurchaseInvoiceRow {
  id: string;
  invoice_number: string;
  invoice_date: string;
  due_date: string | null;
  subtotal: number;
  tax_amount: number;
  total_amount: number;
  paid_amount: number;
  balance_amount: number;
  document_status: string;
  payment_status: string;
  suppliers: { id: string; name: string; phone: string | null; gstin: string | null } | null;
}

export default function AccountsPage() {
  const { ctx, can } = useAuth();
  const [data, setData] = useState<{
    salesInvoices: SalesInvoiceRow[];
    purchaseInvoices: PurchaseInvoiceRow[];
    billableTrips: {
      id: string;
      trip_number: string;
      customer_id: string;
      sales_amount_est: number;
      customers: { name: string } | null;
    }[];
    purchaseBillableTrips: {
      id: string;
      trip_number: string;
      supplier_id: string;
      purchase_amount_est: number;
      suppliers: { name: string } | null;
    }[];
  } | null>(null);
  const [tab, setTab] = useState<"all" | "sales" | "purchase">("all");
  const [search, setSearch] = useState("");
  const [actionError, setActionError] = useState<string | null>(null);
  const [shareInvoice, setShareInvoice] = useState<ShareableInvoice | null>(null);

  const load = useCallback(async () => {
    if (!ctx) return;
    setActionError(null);
    const supabase = getSupabase();
    const orgId = ctx.organizationId;
    const [salesRes, purRes, tripRes, pItemsRes, custRes, supRes] = await Promise.all([
      supabase
        .from("sales_invoices")
        .select(
          "id, customer_id, invoice_number, invoice_date, due_date, subtotal, tax_amount, total_amount, paid_amount, balance_amount, document_status, payment_status",
        )
        .eq("organization_id", orgId)
        .order("invoice_date", { ascending: false })
        .limit(80),
      supabase
        .from("purchase_invoices")
        .select(
          "id, supplier_id, invoice_number, invoice_date, due_date, subtotal, tax_amount, total_amount, paid_amount, balance_amount, document_status, payment_status",
        )
        .eq("organization_id", orgId)
        .order("invoice_date", { ascending: false })
        .limit(80),
      supabase
        .from("trips")
        .select("id, trip_number, customer_id, supplier_id, sales_amount_est, purchase_amount_est, billing_status")
        .eq("organization_id", orgId)
        .neq("operational_status", "cancelled")
        .eq("delivery_status", "verified")
        .order("trip_date", { ascending: false })
        .limit(100),
      supabase
        .from("purchase_invoice_items" as "sales_invoice_items")
        .select("trip_id")
        .eq("organization_id", orgId),
      supabase
        .from("customers")
        .select("id, name, phone, gstin")
        .eq("organization_id", orgId),
      supabase
        .from("suppliers")
        .select("id, name, phone, gstin")
        .eq("organization_id", orgId),
    ]);

    if (salesRes.error) setActionError(salesRes.error.message);
    else if (purRes.error) setActionError(purRes.error.message);
    else if (tripRes.error) setActionError(tripRes.error.message);

    const custMap = new Map((custRes.data ?? []).map((c) => [c.id, c]));
    const supMap = new Map((supRes.data ?? []).map((s) => [s.id, s]));
    const billedPurchaseTripIds = new Set(
      ((pItemsRes.data ?? []) as { trip_id: string | null }[]).map((r) => r.trip_id).filter(Boolean),
    );
    const verifiedTrips = tripRes.data ?? [];

    setData({
      salesInvoices: (salesRes.data ?? []).map((inv) => ({
        ...inv,
        customers: custMap.get(inv.customer_id) ?? null,
      })) as unknown as SalesInvoiceRow[],
      purchaseInvoices: (purRes.data ?? []).map((inv) => ({
        ...inv,
        suppliers: supMap.get(inv.supplier_id) ?? null,
      })) as unknown as PurchaseInvoiceRow[],
      billableTrips: verifiedTrips
        .filter((t) => t.billing_status === "not_billed" || t.billing_status === "partially_billed")
        .map((t) => {
          const c = custMap.get(t.customer_id);
          return {
            ...t,
            customers: c ? { name: c.name } : null,
          };
        }) as never,
      purchaseBillableTrips: verifiedTrips
        .filter((t) => !billedPurchaseTripIds.has(t.id))
        .map((t) => {
          const s = supMap.get(t.supplier_id);
          return {
            ...t,
            suppliers: s ? { name: s.name } : null,
          };
        }) as never,
    });
  }, [ctx]);

  useEffect(() => {
    void load();
  }, [load]);

  async function postInvoice(invoiceId: string) {
    if (!ctx) return;
    setActionError(null);
    const supabase = getSupabase();
    const { error } = await supabase.rpc("post_sales_invoice", {
      p_org_id: ctx.organizationId,
      p_invoice_id: invoiceId,
    });
    if (error) {
      setActionError(error.message);
      return;
    }
    void load();
  }

  async function postPurchaseInvoice(invoiceId: string) {
    if (!ctx) return;
    setActionError(null);
    const { error } = await getSupabase().rpc("post_purchase_invoice" as never, {
      p_org_id: ctx.organizationId,
      p_invoice_id: invoiceId,
    } as never);
    if (error) {
      setActionError(error.message);
      return;
    }
    void load();
  }

  const totalReceivable = (data?.salesInvoices ?? [])
    .filter((i) => i.document_status === "posted")
    .reduce((s, i) => s + Number(i.balance_amount ?? 0), 0);
  const totalPayable = (data?.purchaseInvoices ?? [])
    .filter((i) => i.document_status === "posted")
    .reduce((s, i) => s + Number(i.balance_amount ?? 0), 0);

  const q = search.trim().toLowerCase();
  const filteredSales = (data?.salesInvoices ?? []).filter(
    (inv) =>
      !q ||
      inv.invoice_number.toLowerCase().includes(q) ||
      (inv.customers?.name ?? "").toLowerCase().includes(q),
  );
  const filteredPurchases = (data?.purchaseInvoices ?? []).filter(
    (inv) =>
      !q ||
      inv.invoice_number.toLowerCase().includes(q) ||
      (inv.suppliers?.name ?? "").toLowerCase().includes(q),
  );

  function openCustomerShare(inv: SalesInvoiceRow) {
    setShareInvoice({
      id: inv.id,
      kind: "customer",
      invoiceNumber: inv.invoice_number,
      invoiceDate: inv.invoice_date,
      dueDate: inv.due_date,
      partyName: inv.customers?.name ?? "Customer",
      partyPhone: inv.customers?.phone ?? null,
      partyGstin: inv.customers?.gstin ?? null,
      subtotal: Number(inv.subtotal ?? 0),
      taxAmount: Number(inv.tax_amount ?? 0),
      totalAmount: Number(inv.total_amount ?? 0),
      paidAmount: Number(inv.paid_amount ?? 0),
      balanceAmount: Number(inv.balance_amount ?? 0),
      documentStatus: inv.document_status,
      paymentStatus: inv.payment_status,
    });
  }

  function openQuarryShare(inv: PurchaseInvoiceRow) {
    setShareInvoice({
      id: inv.id,
      kind: "quarry",
      invoiceNumber: inv.invoice_number,
      invoiceDate: inv.invoice_date,
      dueDate: inv.due_date,
      partyName: inv.suppliers?.name ?? "Quarry / Supplier",
      partyPhone: inv.suppliers?.phone ?? null,
      partyGstin: inv.suppliers?.gstin ?? null,
      subtotal: Number(inv.subtotal ?? 0),
      taxAmount: Number(inv.tax_amount ?? 0),
      totalAmount: Number(inv.total_amount ?? 0),
      paidAmount: Number(inv.paid_amount ?? 0),
      balanceAmount: Number(inv.balance_amount ?? 0),
      documentStatus: inv.document_status,
      paymentStatus: inv.payment_status,
    });
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-ink sm:text-xl md:text-2xl">Accounts &amp; Finance</h1>
          <p className="text-xs text-muted sm:text-sm">
            Customer &amp; quarry invoices, WhatsApp sharing, expenses, and payments
          </p>
        </div>
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <Link
            to="/accounts/expenses"
            className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-md border border-border bg-surface px-3.5 text-sm font-medium text-ink hover:bg-canvas sm:flex-none"
          >
            Expense Bills
          </Link>
          <Link
            to="/accounts/payments"
            className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-md bg-blue-700 px-3.5 text-sm font-medium text-white hover:bg-[#0B3258] sm:flex-none"
          >
            Payments &amp; Advances
          </Link>
        </div>
      </div>

      {actionError && <ErrorRetry message={actionError} onRetry={() => void load()} />}

      {!can("accounts.invoices.view") ? (
        <NoPermissionState message="Your role does not include permission to view invoices and accounts." />
      ) : !data ? (
        <PageSkeleton />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatMetric label="Sales Invoices" value={data.salesInvoices.length} />
            <StatMetric label="Receivables" value={formatCurrency(totalReceivable, ctx?.currencyCode)} />
            <StatMetric label="Payables" value={formatCurrency(totalPayable, ctx?.currencyCode)} />
            <StatMetric label="Billable Verified Trips" value={data.billableTrips.length} />
          </div>

          <div className="flex flex-wrap gap-3">
            <ConsolidatedInvoiceBuilder
              billableTrips={data.billableTrips}
              currencyCode={ctx?.currencyCode ?? "INR"}
              onChanged={() => void load()}
            />
            <PurchaseInvoiceBuilder
              billableTrips={data.purchaseBillableTrips}
              currencyCode={ctx?.currencyCode ?? "INR"}
              onChanged={() => void load()}
            />
          </div>

          {/* Responsive Filter & Search Bar */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex rounded-md border border-border bg-surface p-1">
              {[
                { id: "all", label: "All Invoices" },
                { id: "sales", label: `Customers (${data.salesInvoices.length})` },
                { id: "purchase", label: `Quarries (${data.purchaseInvoices.length})` },
              ].map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id as "all" | "sales" | "purchase")}
                  className={`min-h-[38px] flex-1 rounded px-3 text-xs font-medium transition-colors sm:flex-none ${
                    tab === item.id ? "bg-navy-950 text-white" : "text-muted hover:text-ink"
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search invoice # or party..."
              className="h-11 w-full rounded-md border border-border bg-surface px-3 text-base text-ink focus:border-teal-500 focus:outline-none sm:w-64 sm:text-sm"
            />
          </div>

          <div className={`grid grid-cols-1 gap-4 ${tab === "all" ? "lg:grid-cols-2" : ""}`}>
            {(tab === "all" || tab === "sales") && (
              <Panel>
                <PanelHeader
                  title="Customer Sales Invoices"
                  description="Share invoices on WhatsApp, print PDF, or post drafts"
                />
                <div className="divide-y divide-border">
                  {filteredSales.length === 0 ? (
                    <div className="p-6 text-center text-xs text-muted">No matching sales invoices.</div>
                  ) : (
                    filteredSales.map((inv) => (
                      <div
                        key={inv.id}
                        className="flex flex-col gap-3 px-4 py-3 text-xs sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="min-w-0">
                          <div className="truncate font-mono text-sm font-semibold text-ink sm:text-xs">
                            {inv.invoice_number} · {inv.customers?.name ?? "Customer"}
                          </div>
                          <div className="mt-0.5 text-muted">
                            {formatDate(inv.invoice_date)} · Total:{" "}
                            <span className="font-medium tabular-nums text-ink">
                              {formatCurrency(inv.total_amount, ctx?.currencyCode)}
                            </span>{" "}
                            · Bal:{" "}
                            <span className="font-medium tabular-nums text-teal-700">
                              {formatCurrency(inv.balance_amount, ctx?.currencyCode)}
                            </span>
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge tone={statusTone(inv.document_status)}>{inv.document_status}</Badge>
                          <Badge tone={statusTone(inv.payment_status)}>{inv.payment_status}</Badge>
                          <button
                            type="button"
                            onClick={() => openCustomerShare(inv)}
                            title="Share invoice on WhatsApp or Print"
                            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-teal-700/30 bg-[#E8F2EE] px-2.5 text-xs font-medium text-teal-700 hover:bg-[#d8ebe4]"
                          >
                            <WhatsAppIcon className="h-4 w-4" />
                            <span>WhatsApp</span>
                          </button>
                          {inv.document_status === "draft" && (
                            <button
                              type="button"
                              onClick={() => void postInvoice(inv.id)}
                              className="inline-flex min-h-[38px] items-center rounded-md border border-blue-700 px-2.5 text-xs font-medium text-blue-700 hover:bg-[#EBF2F7]"
                            >
                              Post
                            </button>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </Panel>
            )}

            {(tab === "all" || tab === "purchase") && (
              <Panel>
                <PanelHeader
                  title="Quarry &amp; Supplier Purchase Invoices"
                  description="Share quarry bills on WhatsApp or print summary"
                />
                <div className="divide-y divide-border">
                  {filteredPurchases.length === 0 ? (
                    <div className="p-6 text-center text-xs text-muted">No matching purchase invoices.</div>
                  ) : (
                    filteredPurchases.map((inv) => (
                      <div
                        key={inv.id}
                        className="flex flex-col gap-3 px-4 py-3 text-xs sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="min-w-0">
                          <div className="truncate font-mono text-sm font-semibold text-ink sm:text-xs">
                            {inv.invoice_number} · {inv.suppliers?.name ?? "Quarry / Supplier"}
                          </div>
                          <div className="mt-0.5 text-muted">
                            {formatDate(inv.invoice_date)} · Total:{" "}
                            <span className="font-medium tabular-nums text-ink">
                              {formatCurrency(inv.total_amount, ctx?.currencyCode)}
                            </span>{" "}
                            · Bal:{" "}
                            <span className="font-medium tabular-nums text-teal-700">
                              {formatCurrency(inv.balance_amount, ctx?.currencyCode)}
                            </span>
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge tone={statusTone(inv.document_status)}>{inv.document_status}</Badge>
                          <Badge tone={statusTone(inv.payment_status)}>{inv.payment_status}</Badge>
                          <button
                            type="button"
                            onClick={() => openQuarryShare(inv)}
                            title="Share quarry invoice on WhatsApp or Print"
                            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-teal-700/30 bg-[#E8F2EE] px-2.5 text-xs font-medium text-teal-700 hover:bg-[#d8ebe4]"
                          >
                            <WhatsAppIcon className="h-4 w-4" />
                            <span>WhatsApp</span>
                          </button>
                          {inv.document_status === "draft" && (
                            <button
                              type="button"
                              onClick={() => void postPurchaseInvoice(inv.id)}
                              className="inline-flex min-h-[38px] items-center rounded-md border border-blue-700 px-2.5 text-xs font-medium text-blue-700 hover:bg-[#EBF2F7]"
                            >
                              Post
                            </button>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </Panel>
            )}
          </div>
        </>
      )}

      <InvoiceShareModal invoice={shareInvoice} onClose={() => setShareInvoice(null)} />
    </div>
  );
}
