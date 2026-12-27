import { describe, expect, it } from "vitest";
import { buildSafeCsv, sanitizeCsvCell } from "@/lib/security/csv";
import { getSafeNextPath } from "@/lib/security/redirect";
import { fail, ok } from "@/lib/dal/types";

describe("Phase 1: CSV Formula Neutralization", () => {
  it("neutralizes cells starting with =, +, -, @, tab, or CR", () => {
    expect(sanitizeCsvCell("=CMD()")).toBe("'=CMD()");
    expect(sanitizeCsvCell("+1+1")).toBe("'+1+1");
    expect(sanitizeCsvCell("-100")).toBe("'-100");
    expect(sanitizeCsvCell("@SUM(A1)")).toBe("'@SUM(A1)");
    expect(sanitizeCsvCell("\tfoo")).toBe("'\tfoo");
    expect(sanitizeCsvCell("\rbar")).toBe('"\'\rbar"');
  });

  it("builds safe CSV rows with proper quoting", () => {
    const csv = buildSafeCsv(["Name", "Formula"], [["Normal, Co", "=1+1"]]);
    expect(csv).toBe('Name,Formula\n"Normal, Co",\'=1+1');
  });
});

describe("Phase 1: Safe Same-Origin Redirect (?next=)", () => {
  it("allows valid relative same-origin paths", () => {
    expect(getSafeNextPath("/operations")).toBe("/operations");
    expect(getSafeNextPath("/accounts/payments?status=unpaid")).toBe("/accounts/payments?status=unpaid");
  });

  it("rejects protocol-relative, external, and backslash URLs", () => {
    expect(getSafeNextPath("//evil.com")).toBe("/dashboard");
    expect(getSafeNextPath("https://evil.com/phish")).toBe("/dashboard");
    expect(getSafeNextPath("/\\evil.com")).toBe("/dashboard");
    expect(getSafeNextPath(undefined)).toBe("/dashboard");
  });
});

describe("Phase 1: ActionResult contract", () => {
  it("returns structured ok and fail shapes", () => {
    const success = ok({ id: "123" });
    expect(success).toEqual({ ok: true, data: { id: "123" } });

    const failure = fail("VALIDATION_ERROR", "Invalid rate", { sellingRate: ["Must be > 0"] });
    expect(failure.ok).toBe(false);
    if (!failure.ok) {
      expect(failure.error.code).toBe("VALIDATION_ERROR");
      expect(failure.error.fieldErrors?.sellingRate).toEqual(["Must be > 0"]);
    }
  });
});
