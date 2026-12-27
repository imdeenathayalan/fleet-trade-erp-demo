import { z } from "zod";

const publicEnvSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z
    .string()
    .min(1, "NEXT_PUBLIC_SUPABASE_URL (or VITE_SUPABASE_URL) is required in .env.local")
    .url("Supabase URL must be a valid URL")
    .refine(
      (val) =>
        val.startsWith("https://") ||
        val.startsWith("http://localhost") ||
        val.startsWith("http://127.0.0.1"),
      "Supabase URL must use HTTPS (or localhost for local development)"
    )
    .transform((val) => val.replace(/\/rest\/v1\/?$/, "").replace(/\/+$/, "")),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z
    .string()
    .min(1, "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY (or VITE_SUPABASE_PUBLISHABLE_KEY) is required in .env.local")
    .refine(
      (val) => val.startsWith("sb_publishable_") || val.startsWith("eyJ"),
      "Supabase key must be a valid publishable or anon key"
    ),
});

export type PublicEnv = z.infer<typeof publicEnvSchema>;

function readRawEnv(): Record<string, string | undefined> {
  const metaEnv =
    typeof import.meta !== "undefined" && (import.meta as { env?: Record<string, string> }).env
      ? (import.meta as { env: Record<string, string> }).env
      : {};
  const procEnv = typeof process !== "undefined" && process.env ? process.env : {};

  return {
    NEXT_PUBLIC_SUPABASE_URL:
      procEnv.NEXT_PUBLIC_SUPABASE_URL ??
      metaEnv.NEXT_PUBLIC_SUPABASE_URL ??
      metaEnv.VITE_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:
      procEnv.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
      metaEnv.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
      metaEnv.VITE_SUPABASE_PUBLISHABLE_KEY,
  };
}

export function getPublicEnv(): PublicEnv {
  const raw = readRawEnv();
  const parsed = publicEnvSchema.safeParse(raw);

  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((issue) => `• ${issue.path.join(".")}: ${issue.message}`)
      .join("\n");
    throw new Error(
      `Invalid or missing Supabase environment configuration:\n${issues}\n\nCheck .env.local and .env.example.`
    );
  }

  return parsed.data;
}

export function isSupabaseConfigured(): boolean {
  try {
    getPublicEnv();
    return true;
  } catch {
    return false;
  }
}

export function getServerSecretKey(): string | undefined {
  if (typeof window !== "undefined") {
    throw new Error("SECURITY VIOLATION: Attempted to read SUPABASE_SECRET_KEY in browser context.");
  }
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!key || key.trim().length === 0) return undefined;
  return key.trim();
}
