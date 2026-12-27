import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { validateUploadFile } from "@/lib/storage-upload";
import { getFinancialYearLabel } from "@/lib/dal/context";
import { getSafeNextPath } from "@/lib/security/redirect";

describe("Upload Validation, Financial Year, and Bundle Security", () => {
  it("validates allowed MIME types and 5 MB size cap", () => {
    const okPng = new File(["abc"], "slip.png", { type: "image/png" });
    expect(validateUploadFile(okPng)).toBeNull();

    const okPdf = new File(["%PDF"], "invoice.pdf", { type: "application/pdf" });
    expect(validateUploadFile(okPdf)).toBeNull();

    const badSvg = new File(["<svg/>"], "xss.svg", { type: "image/svg+xml" });
    expect(validateUploadFile(badSvg)).toMatch(/Only JPG, PNG, WebP, or PDF/);

    const badExe = new File(["mz"], "malware.exe", { type: "application/x-msdownload" });
    expect(validateUploadFile(badExe)).toMatch(/Only JPG, PNG, WebP, or PDF/);

    const oversized = new File([new Uint8Array(5 * 1024 * 1024 + 1)], "big.jpg", {
      type: "image/jpeg",
    });
    expect(validateUploadFile(oversized)).toMatch(/5 MB or less/);
  });

  it("computes Indian Financial Year (April-March) accurately", () => {
    expect(getFinancialYearLabel(new Date("2026-03-31T10:00:00+05:30"))).toBe("FY25-26");
    expect(getFinancialYearLabel(new Date("2026-04-01T10:00:00+05:30"))).toBe("FY26-27");
  });

  it("blocks open-redirect payloads in ?next=", () => {
    expect(getSafeNextPath("/accounts", "/dashboard")).toBe("/accounts");
    expect(getSafeNextPath("https://evil.com/phish", "/dashboard")).toBe("/dashboard");
    expect(getSafeNextPath("//evil.com", "/dashboard")).toBe("/dashboard");
    expect(getSafeNextPath("javascript:alert(1)", "/dashboard")).toBe("/dashboard");
  });

  it("never exposes service_role or SUPABASE_SECRET_KEY in built dist/ assets", () => {
    const distAssets = path.join(process.cwd(), "dist", "assets");
    if (!fs.existsSync(distAssets)) return;
    const files = fs.readdirSync(distAssets).filter((f) => f.endsWith(".js"));
    for (const file of files) {
      const content = fs.readFileSync(path.join(distAssets, file), "utf8");
      expect(content).not.toContain("SUPABASE_SECRET_KEY");
      expect(content).not.toContain("service_role");
    }
  });
});
