const FORMULA_PREFIXES = ["=", "+", "-", "@", "\t", "\r"];

export function sanitizeCsvCell(val: string | number | null | undefined): string {
  const raw = String(val ?? "");
  const neutralized =
    raw.length > 0 && FORMULA_PREFIXES.some((prefix) => raw.startsWith(prefix))
      ? `'${raw}`
      : raw;

  if (
    neutralized.includes(",") ||
    neutralized.includes('"') ||
    neutralized.includes("\n") ||
    neutralized.includes("\r")
  ) {
    return `"${neutralized.replace(/"/g, '""')}"`;
  }
  return neutralized;
}

export function buildSafeCsv(
  headers: string[],
  rows: (string | number | null | undefined)[][]
): string {
  return [
    headers.map(sanitizeCsvCell).join(","),
    ...rows.map((r) => r.map(sanitizeCsvCell).join(",")),
  ].join("\n");
}
