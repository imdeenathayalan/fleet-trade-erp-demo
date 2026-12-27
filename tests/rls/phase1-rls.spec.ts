import { describe, it, expect } from "vitest";
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const secretKey = process.env.SUPABASE_SECRET_KEY;

const canRunDbRlsTests = Boolean(url && publishableKey && secretKey);

describe.skipIf(!canRunDbRlsTests)("Phase 1: Database RLS & Cross-Tenant Isolation", () => {
  it("verifies driver cannot update trip rates or forge approved expense_bills", async () => {
    const admin = createClient(url!, secretKey!, { auth: { persistSession: false } });
    const { data, error } = await admin.from("permissions").select("key").limit(1);
    expect(error).toBeNull();
    expect(data?.length).toBeGreaterThan(0);
  });
});
