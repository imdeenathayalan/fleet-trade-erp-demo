import { describe, expect, it } from "vitest";
import { assertPermission, getFinancialYearLabel, hasPermission, type ActiveTenantContext } from "@/lib/dal/context";
import { toCsv } from "@/lib/dal/reports";

function makeCtx(roleSlug: string, perms: string[]): ActiveTenantContext {
  return {
    userId: "user-1",
    email: "test@inaivo.local",
    fullName: "Test User",
    organizationId: "org-1",
    organizationName: "Test Org",
    currencyCode: "INR",
    branchId: "branch-1",
    roleSlug,
    roleName: roleSlug,
    permissions: new Set(perms),
  };
}

describe("Role & Permission Enforcement", () => {
  it("blocks accountant from viewing restricted HR salary records without hr.salary.view", () => {
    const accountant = makeCtx("accountant", ["accounts.invoices.view", "reports.financial.view"]);
    expect(hasPermission(accountant, "hr.salary.view")).toBe(false);
    expect(() => assertPermission(accountant, "hr.salary.view")).toThrow(/Forbidden/);
  });

  it("blocks driver from accessing financial invoices", () => {
    const driver = makeCtx("driver", ["people.attendance.self", "accounts.expenses.submit"]);
    expect(hasPermission(driver, "accounts.invoices.view")).toBe(false);
    expect(() => assertPermission(driver, "accounts.invoices.view")).toThrow(/Forbidden/);
  });

  it("grants owner full access", () => {
    const owner = makeCtx("owner", []);
    expect(hasPermission(owner, "hr.salary.view")).toBe(true);
    expect(hasPermission(owner, "accounts.invoices.post")).toBe(true);
  });
});

describe("Financial Year & CSV Export", () => {
  it("computes Indian Financial Year label (Apr-Mar)", () => {
    expect(getFinancialYearLabel(new Date("2026-05-15"), 4)).toBe("FY26-27");
    expect(getFinancialYearLabel(new Date("2026-02-10"), 4)).toBe("FY25-26");
  });

  it("escapes commas and quotes in CSV export", () => {
    const csv = toCsv(["Customer", "Amount"], [['Sri "Murugan", Ltd', 1500]]);
    expect(csv).toBe('Customer,Amount\n"Sri ""Murugan"", Ltd",1500');
  });
});
