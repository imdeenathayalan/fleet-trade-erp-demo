import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();

describe("Step 2 Security Hardening", () => {
  it("does not hardcode personal superadmin emails in client source", () => {
    const authCtx = fs.readFileSync(path.join(ROOT, "src/context/auth-context.tsx"), "utf8");
    expect(authCtx.toLowerCase()).not.toContain("inaivosoftwares@gmail.com");
    expect(authCtx.toLowerCase()).not.toContain("imdeenathayalan@gmail.com");
  });

  it("enforces MFA (aal2), table-only allowlist, and archive-instead-of-delete in Migration 010", () => {
    const sql = fs.readFileSync(
      path.join(ROOT, "supabase/migrations/20261226000010_step2_security_hardening.sql"),
      "utf8",
    );
    expect(sql).toContain("auth.jwt()->>'aal'");
    expect(sql).toContain("'aal2'");
    expect(sql).toContain("DROP FUNCTION IF EXISTS public.superadmin_delete_company(UUID);");
    expect(sql).toContain("CREATE OR REPLACE FUNCTION public.superadmin_archive_company");
    expect(sql).toContain("FOR UPDATE");
    expect(sql).toContain("guard_organization_member_changes");
    expect(sql).toContain("guard_member_permissions_self");
    expect(sql).toContain("NOT IN ('suspended', 'archived')");
  });

  it("includes Content-Security-Policy and HSTS in vercel.json", () => {
    const vercel = JSON.parse(fs.readFileSync(path.join(ROOT, "vercel.json"), "utf8")) as {
      headers: { headers: { key: string; value: string }[] }[];
    };
    const headerKeys = (vercel.headers[0]?.headers ?? []).map((h) => h.key);
    expect(headerKeys).toContain("Content-Security-Policy");
    expect(headerKeys).toContain("Strict-Transport-Security");
  });
});
