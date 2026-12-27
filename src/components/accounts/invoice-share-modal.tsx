import { useEffect, useState } from "react";
import { getSupabase } from "@/lib/supabase/browser";
import { useAuth } from "@/context/auth-context";
import { Button } from "@/components/ui/button";
import { Badge, statusTone } from "@/components/ui/badge";
import { CloseIcon, PrinterIcon, WhatsAppIcon } from "@/components/icons/inaivo-icons";
import {
  buildInvoiceWhatsAppMessage,
  buildWhatsAppShareUrl,
  normalizeWhatsAppPhone,
  type WhatsAppInvoiceItem,
} from "@/lib/whatsapp";
import { formatCurrency, formatDate } from "@/lib/utils";

export interface ShareableInvoice {
  id: string;
  kind: "customer" | "quarry";
  invoiceNumber: string;
  invoiceDate: string;
  dueDate: string | null;
  partyName: string;
  partyPhone: string | null;
  partyGstin: string | null;
  subtotal: number;
  taxAmount: number;
  totalAmount: number;
  paidAmount: number;
  balanceAmount: number;
  documentStatus: string;
  paymentStatus: string;
}

export function InvoiceShareModal({
  invoice,
  onClose,
}: {
  invoice: ShareableInvoice | null;
  onClose: () => void;
}) {
  const { ctx } = useAuth();
  const [items, setItems] = useState<WhatsAppInvoiceItem[]>([]);
  const [orgGstin, setOrgGstin] = useState<string | null>(null);
  const [phone, setPhone] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!invoice || !ctx) return;
    setPhone(invoice.partyPhone ?? "");
    setCopied(false);
    setLoading(true);

    const supabase = getSupabase();
    const itemsPromise =
      invoice.kind === "customer"
        ? supabase
            .from("sales_invoice_items")
            .select("description, quantity, rate, line_total")
            .eq("organization_id", ctx.organizationId)
            .eq("sales_invoice_id", invoice.id)
        : supabase
            .from("purchase_invoice_items" as "sales_invoice_items")
            .select("description, quantity, rate, line_total")
            .eq("organization_id", ctx.organizationId)
            .eq("purchase_invoice_id" as "sales_invoice_id", invoice.id);

    void Promise.all([
      itemsPromise,
      supabase
        .from("organizations")
        .select("gstin")
        .eq("id", ctx.organizationId)
        .maybeSingle(),
    ]).then(([itemsRes, orgRes]) => {
      const loadedItems = (itemsRes.data ?? []) as unknown as WhatsAppInvoiceItem[];
      const gstin = orgRes.data?.gstin ?? null;
      setItems(loadedItems);
      setOrgGstin(gstin);
      setMessage(
        buildInvoiceWhatsAppMessage({
          kind: invoice.kind,
          organizationName: ctx.organizationName,
          organizationGstin: gstin,
          partyName: invoice.partyName,
          partyGstin: invoice.partyGstin,
          invoiceNumber: invoice.invoiceNumber,
          invoiceDate: invoice.invoiceDate,
          dueDate: invoice.dueDate,
          currencyCode: ctx.currencyCode,
          subtotal: invoice.subtotal,
          taxAmount: invoice.taxAmount,
          totalAmount: invoice.totalAmount,
          paidAmount: invoice.paidAmount,
          balanceAmount: invoice.balanceAmount,
          documentStatus: invoice.documentStatus,
          paymentStatus: invoice.paymentStatus,
          items: loadedItems,
        }),
      );
      setLoading(false);
    });
  }, [invoice, ctx]);

  if (!invoice || !ctx) return null;

  const normalizedPhone = normalizeWhatsAppPhone(phone);
  const waUrl = buildWhatsAppShareUrl(phone, message);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard fallback ignored if blocked
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#03132F]/55 p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="invoice-share-title"
    >
      <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-t-xl border border-border bg-surface shadow-xl sm:rounded-xl">
        <div className="no-print sticky top-0 z-10 flex items-center justify-between border-b border-border bg-surface px-4 py-3 sm:px-5">
          <div>
            <h2 id="invoice-share-title" className="text-base font-semibold text-ink">
              {invoice.kind === "customer" ? "Customer Invoice" : "Quarry / Supplier Invoice"} ·{" "}
              <span className="font-mono">{invoice.invoiceNumber}</span>
            </h2>
            <p className="text-xs text-muted">{invoice.partyName}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close invoice share dialog"
            className="inline-flex h-10 w-10 items-center justify-center rounded-md text-muted hover:bg-canvas hover:text-ink"
          >
            <CloseIcon className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-4 p-4 sm:p-5">
          {/* Printable Invoice Summary */}
          <div className="rounded-lg border border-border bg-canvas/50 p-4">
            <div className="flex flex-wrap items-start justify-between gap-2 border-b border-border pb-3">
              <div>
                <p className="text-sm font-semibold text-ink">{ctx.organizationName}</p>
                {orgGstin && <p className="font-mono text-xs text-muted">GSTIN: {orgGstin}</p>}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge tone={statusTone(invoice.documentStatus)}>{invoice.documentStatus}</Badge>
                <Badge tone={statusTone(invoice.paymentStatus)}>{invoice.paymentStatus}</Badge>
              </div>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
              <div>
                <span className="block text-muted">
                  {invoice.kind === "customer" ? "Customer" : "Quarry / Supplier"}
                </span>
                <span className="font-medium text-ink">{invoice.partyName}</span>
              </div>
              <div>
                <span className="block text-muted">Invoice Date</span>
                <span className="font-medium text-ink">{formatDate(invoice.invoiceDate)}</span>
              </div>
              <div>
                <span className="block text-muted">Grand Total</span>
                <span className="font-semibold tabular-nums text-ink">
                  {formatCurrency(invoice.totalAmount, ctx.currencyCode)}
                </span>
              </div>
              <div>
                <span className="block text-muted">Balance Due</span>
                <span className="font-semibold tabular-nums text-teal-700">
                  {formatCurrency(invoice.balanceAmount, ctx.currencyCode)}
                </span>
              </div>
            </div>

            {loading ? (
              <div className="mt-3 h-16 animate-pulse rounded bg-white" />
            ) : items.length > 0 ? (
              <div className="mt-3 overflow-x-auto rounded border border-border bg-white">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-border bg-canvas text-muted">
                    <tr>
                      <th className="px-3 py-2 font-medium">Item</th>
                      <th className="px-3 py-2 text-right font-medium">Qty</th>
                      <th className="px-3 py-2 text-right font-medium">Rate</th>
                      <th className="px-3 py-2 text-right font-medium">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {items.map((it, idx) => (
                      <tr key={idx}>
                        <td className="px-3 py-2 text-ink">{it.description}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{it.quantity}</td>
                        <td className="px-3 py-2 text-right tabular-nums">
                          {formatCurrency(it.rate, ctx.currencyCode)}
                        </td>
                        <td className="px-3 py-2 text-right font-medium tabular-nums">
                          {formatCurrency(it.line_total, ctx.currencyCode)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
          </div>

          {/* WhatsApp Share Form */}
          <div className="no-print space-y-3 rounded-lg border border-border bg-white p-4">
            <div className="flex items-center gap-2">
              <WhatsAppIcon className="h-5 w-5 text-teal-700" />
              <h3 className="text-sm font-semibold text-ink">Share via WhatsApp</h3>
            </div>

            <div>
              <label htmlFor="wa-phone" className="mb-1 block text-xs font-medium text-ink">
                {invoice.kind === "customer" ? "Customer" : "Quarry / Supplier"} WhatsApp Number
              </label>
              <input
                id="wa-phone"
                type="tel"
                inputMode="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="10-digit mobile or with country code (e.g. 9876543210)"
                className="h-11 w-full rounded-md border border-border bg-white px-3 text-base text-ink focus:border-teal-500 focus:outline-none sm:text-sm"
              />
              <p className="mt-1 text-xs text-muted">
                {normalizedPhone
                  ? `Will open WhatsApp chat with +${normalizedPhone}`
                  : "Leave blank to choose a contact directly inside WhatsApp."}
              </p>
            </div>

            <div>
              <label htmlFor="wa-msg" className="mb-1 block text-xs font-medium text-ink">
                Message Preview
              </label>
              <textarea
                id="wa-msg"
                rows={6}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                className="w-full rounded-md border border-border bg-canvas/40 p-3 font-mono text-xs text-ink focus:border-teal-500 focus:outline-none"
              />
            </div>

            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap items-center gap-2">
                <Button type="button" variant="secondary" onClick={() => window.print()}>
                  <PrinterIcon className="h-4 w-4" />
                  Print / Save PDF
                </Button>
                <Button type="button" variant="secondary" onClick={() => void handleCopy()}>
                  {copied ? "Copied!" : "Copy Text"}
                </Button>
              </div>
              <a
                href={waUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-[#085663]"
              >
                <WhatsAppIcon className="h-4 w-4" />
                Send on WhatsApp
              </a>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
