import { describe, expect, it } from "vitest";
import {
  buildInvoiceWhatsAppMessage,
  buildWhatsAppShareUrl,
  normalizeWhatsAppPhone,
} from "@/lib/whatsapp";

describe("WhatsApp invoice sharing helpers", () => {
  it("normalizes 10-digit, leading-zero, and formatted Indian mobile numbers", () => {
    expect(normalizeWhatsAppPhone("9876543210")).toBe("919876543210");
    expect(normalizeWhatsAppPhone("09876543210")).toBe("919876543210");
    expect(normalizeWhatsAppPhone("+91 98765-43210")).toBe("919876543210");
    expect(normalizeWhatsAppPhone("12345")).toBeNull();
    expect(normalizeWhatsAppPhone(null)).toBeNull();
  });

  it("builds formatted WhatsApp messages for both customer and quarry invoices", () => {
    const customerMsg = buildInvoiceWhatsAppMessage({
      kind: "customer",
      organizationName: "Inaivo Aggregates",
      organizationGstin: "29ABCDE1234F1Z5",
      partyName: "Apex Infra Pvt Ltd",
      partyGstin: "29AAAAA0000A1Z5",
      invoiceNumber: "INV-2627-0001",
      invoiceDate: "2026-12-26",
      dueDate: "2027-01-10",
      currencyCode: "INR",
      subtotal: 10000,
      taxAmount: 500,
      totalAmount: 10500,
      paidAmount: 2500,
      balanceAmount: 8000,
      documentStatus: "posted",
      paymentStatus: "partially_paid",
      items: [{ description: "20mm Blue Metal", quantity: 10, rate: 1000, line_total: 10000 }],
    });

    expect(customerMsg).toContain("TAX INVOICE / BILLING SUMMARY");
    expect(customerMsg).toContain("Customer: *Apex Infra Pvt Ltd*");
    expect(customerMsg).toContain("INV-2627-0001");
    expect(customerMsg).toContain("20mm Blue Metal");

    const quarryMsg = buildInvoiceWhatsAppMessage({
      kind: "quarry",
      organizationName: "Inaivo Aggregates",
      partyName: "Sri Balaji Quarry",
      invoiceNumber: "PINV-2627-0004",
      invoiceDate: "2026-12-26",
      currencyCode: "INR",
      subtotal: 7000,
      taxAmount: 350,
      totalAmount: 7350,
      paidAmount: 0,
      balanceAmount: 7350,
      documentStatus: "posted",
      paymentStatus: "unpaid",
    });

    expect(quarryMsg).toContain("QUARRY / SUPPLIER PURCHASE INVOICE");
    expect(quarryMsg).toContain("Quarry / Supplier: *Sri Balaji Quarry*");
    expect(quarryMsg).toContain("PINV-2627-0004");
  });

  it("builds safe wa.me URLs with and without a phone number", () => {
    const withPhone = buildWhatsAppShareUrl("9876543210", "Hello Invoice");
    expect(withPhone).toBe("https://wa.me/919876543210?text=Hello%20Invoice");

    const withoutPhone = buildWhatsAppShareUrl(null, "Hello Invoice");
    expect(withoutPhone).toBe("https://wa.me/?text=Hello%20Invoice");
  });
});
