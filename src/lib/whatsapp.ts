import { formatCurrency, formatDate } from "@/lib/utils";

export interface WhatsAppInvoiceItem {
  description: string;
  quantity: number;
  rate: number;
  line_total: number;
}

export interface WhatsAppInvoicePayload {
  kind: "customer" | "quarry";
  organizationName: string;
  organizationGstin?: string | null;
  partyName: string;
  partyGstin?: string | null;
  invoiceNumber: string;
  invoiceDate: string;
  dueDate?: string | null;
  currencyCode: string;
  subtotal: number;
  taxAmount: number;
  totalAmount: number;
  paidAmount: number;
  balanceAmount: number;
  documentStatus: string;
  paymentStatus: string;
  items?: WhatsAppInvoiceItem[];
}

/**
 * Normalizes a phone number for WhatsApp `wa.me/<digits>` links.
 * Defaults 10-digit Indian mobile numbers to country code `91`.
 */
export function normalizeWhatsAppPhone(phone?: string | null): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, "");
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 11 && digits.startsWith("0")) return `91${digits.slice(1)}`;
  if (digits.length >= 11 && digits.length <= 15) return digits;
  return null;
}

export function buildInvoiceWhatsAppMessage(p: WhatsAppInvoicePayload): string {
  const header =
    p.kind === "customer"
      ? `*TAX INVOICE / BILLING SUMMARY*`
      : `*QUARRY / SUPPLIER PURCHASE INVOICE*`;

  const lines: string[] = [
    header,
    `*${p.organizationName}*${p.organizationGstin ? ` (GSTIN: ${p.organizationGstin})` : ""}`,
    "",
    `Invoice No: *${p.invoiceNumber}*`,
    `Date: ${formatDate(p.invoiceDate)}${p.dueDate ? ` | Due: ${formatDate(p.dueDate)}` : ""}`,
    `${p.kind === "customer" ? "Customer" : "Quarry / Supplier"}: *${p.partyName}*${
      p.partyGstin ? ` (GSTIN: ${p.partyGstin})` : ""
    }`,
    `Status: ${p.documentStatus.toUpperCase()} · ${p.paymentStatus.replace("_", " ").toUpperCase()}`,
  ];

  if (p.items && p.items.length > 0) {
    lines.push("", "*Items:*");
    const preview = p.items.slice(0, 8);
    for (const item of preview) {
      lines.push(
        `• ${item.description}: ${Number(item.quantity).toLocaleString("en-IN")} × ${formatCurrency(
          item.rate,
          p.currencyCode,
        )} = ${formatCurrency(item.line_total, p.currencyCode)}`,
      );
    }
    if (p.items.length > 8) {
      lines.push(`• ...and ${p.items.length - 8} more item(s)`);
    }
  }

  lines.push(
    "",
    `Subtotal: ${formatCurrency(p.subtotal, p.currencyCode)}`,
    `Tax (GST): ${formatCurrency(p.taxAmount, p.currencyCode)}`,
    `*Grand Total: ${formatCurrency(p.totalAmount, p.currencyCode)}*`,
    `Paid: ${formatCurrency(p.paidAmount, p.currencyCode)}`,
    `*Balance Due: ${formatCurrency(p.balanceAmount, p.currencyCode)}*`,
    "",
    `Thank you for doing business with ${p.organizationName}.`,
  );

  return lines.join("\n");
}

export function buildWhatsAppShareUrl(phone: string | null | undefined, message: string): string {
  const normalized = normalizeWhatsAppPhone(phone);
  const encoded = encodeURIComponent(message);
  return normalized ? `https://wa.me/${normalized}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}
