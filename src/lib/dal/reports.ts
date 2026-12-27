import { buildSafeCsv } from "@/lib/security/csv";

export function toCsv(
  headers: string[],
  rows: (string | number | null | undefined)[][]
): string {
  return buildSafeCsv(headers, rows);
}

export function downloadCsv(filename: string, csvContent: string) {
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
