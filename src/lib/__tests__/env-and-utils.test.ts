import { describe, expect, it, vi, afterEach } from "vitest";
import { formatCurrency, formatNumber } from "@/lib/utils";

describe("formatCurrency and formatNumber", () => {
  it("formats INR values with two decimal places", () => {
    const formatted = formatCurrency(12500.5, "INR");
    expect(formatted).toContain("12,500.50");
  });

  it("handles null and undefined safely", () => {
    expect(formatCurrency(null)).toContain("0.00");
    expect(formatNumber(undefined)).toBe("0");
  });
});

describe("env validation", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("normalizes trailing /rest/v1 from NEXT_PUBLIC_SUPABASE_URL", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co/rest/v1");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test_key_123");
    const { getPublicEnv } = await import("@/lib/env");
    const env = getPublicEnv();
    expect(env.NEXT_PUBLIC_SUPABASE_URL).toBe("https://example.supabase.co");
  });

  it("throws a clear error when Supabase credentials are missing", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "");
    const { getPublicEnv } = await import("@/lib/env");
    expect(() => getPublicEnv()).toThrow(/Invalid or missing Supabase environment configuration/);
  });
});
