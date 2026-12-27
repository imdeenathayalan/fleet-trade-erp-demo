/**
 * Validates a redirect path so only relative same-origin paths are allowed.
 * Rejects protocol-relative URLs (//evil.com), absolute URLs, and backslash tricks.
 */
export function getSafeNextPath(nextParam: string | null | undefined, fallback = "/dashboard"): string {
  if (!nextParam) return fallback;
  const trimmed = nextParam.trim();
  if (!trimmed.startsWith("/")) return fallback;
  if (trimmed.startsWith("//") || trimmed.startsWith("/\\") || trimmed.includes("\\")) {
    return fallback;
  }
  try {
    const parsed = new URL(trimmed, "https://inaivo.local");
    if (parsed.origin !== "https://inaivo.local") return fallback;
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return fallback;
  }
}
