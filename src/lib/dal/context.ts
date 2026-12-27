export interface ActiveTenantContext {
  userId: string;
  email: string;
  fullName: string;
  organizationId: string;
  organizationName: string;
  currencyCode: string;
  branchId: string | null;
  roleSlug: string;
  roleName: string;
  permissions: Set<string>;
}

export function hasPermission(ctx: ActiveTenantContext, key: string): boolean {
  if (ctx.roleSlug === "owner") return true;
  return ctx.permissions.has(key);
}

export function assertPermission(ctx: ActiveTenantContext, key: string): void {
  if (!hasPermission(ctx, key)) {
    throw new Error(`Forbidden: missing required permission '${key}'`);
  }
}

export function getFinancialYearLabel(date = new Date(), startMonth = 4): string {
  const kolkata = new Date(
    date.toLocaleString("en-US", { timeZone: "Asia/Kolkata" })
  );
  const year = kolkata.getFullYear();
  const month = kolkata.getMonth() + 1;
  const startYear = month >= startMonth ? year : year - 1;
  const endYearShort = String((startYear + 1) % 100).padStart(2, "0");
  return `FY${String(startYear).slice(-2)}-${endYearShort}`;
}

export function getTodayKolkataDate(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === "year")?.value ?? "2026";
  const m = parts.find((p) => p.type === "month")?.value ?? "01";
  const d = parts.find((p) => p.type === "day")?.value ?? "01";
  return `${y}-${m}-${d}`;
}
