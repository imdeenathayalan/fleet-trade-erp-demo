"use client";

import { useState } from "react";
import {
  flexRender,
  getCoreRowModel,
  getPaginationRowModel,
  useReactTable,
  type ColumnDef,
} from "@tanstack/react-table";
import { WormPagination } from "@/components/motion/table-tab-motions";
import { cn } from "@/lib/utils";

export function DataTable<TData>({
  columns,
  data,
  pageSize = 15,
  emptyMessage = "No records found.",
}: {
  columns: ColumnDef<TData, unknown>[];
  data: TData[];
  pageSize?: number;
  emptyMessage?: string;
}) {
  const [pagination, setPagination] = useState({ pageIndex: 0, pageSize });

  const table = useReactTable({
    data,
    columns,
    state: { pagination },
    onPaginationChange: setPagination,
    getCoreRowModel: getCoreRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
  });

  const totalPages = Math.max(1, table.getPageCount());
  const rows = table.getRowModel().rows;

  return (
    <div className="w-full overflow-hidden rounded-xl border border-border bg-surface">
      {/* Mobile Card List (< 768px) — zero horizontal scrolling */}
      <div className="divide-y divide-border md:hidden">
        {rows.length === 0 ? (
          <div className="px-4 py-8 text-center text-sm text-muted">{emptyMessage}</div>
        ) : (
          rows.map((row) => (
            <div key={row.id} className="space-y-2 p-4">
              {row.getVisibleCells().map((cell) => {
                const header = cell.column.columnDef.header;
                const label = typeof header === "string" ? header : "";
                return (
                  <div key={cell.id} className="flex items-start justify-between gap-3 text-sm">
                    {label && <span className="text-xs font-medium text-muted">{label}</span>}
                    <div className="text-right text-ink">
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </div>
                  </div>
                );
              })}
            </div>
          ))
        )}
      </div>

      {/* Desktop Table (>= 768px) */}
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full border-collapse text-left text-sm">
          <thead className="border-b border-border bg-canvas text-xs font-semibold uppercase tracking-wide text-muted">
            {table.getHeaderGroups().map((hg) => (
              <tr key={hg.id}>
                {hg.headers.map((header) => (
                  <th
                    key={header.id}
                    className={cn(
                      "px-3.5 py-2.5 whitespace-nowrap",
                      (header.column.columnDef.meta as { align?: string } | undefined)?.align === "right" &&
                        "text-right"
                    )}
                  >
                    {header.isPlaceholder
                      ? null
                      : flexRender(header.column.columnDef.header, header.getContext())}
                  </th>
                ))}
              </tr>
            ))}
          </thead>
          <tbody className="divide-y divide-border">
            {rows.length === 0 ? (
              <tr>
                <td colSpan={columns.length} className="px-4 py-8 text-center text-sm text-muted">
                  {emptyMessage}
                </td>
              </tr>
            ) : (
              rows.map((row) => (
                <tr key={row.id} className="hover:bg-canvas/60">
                  {row.getVisibleCells().map((cell) => (
                    <td
                      key={cell.id}
                      className={cn(
                        "px-3.5 py-2.5 text-ink",
                        (cell.column.columnDef.meta as { align?: string } | undefined)?.align === "right" &&
                          "text-right tabular-nums"
                      )}
                    >
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {totalPages > 1 && (
        <div className="flex items-center justify-between border-t border-border px-4 py-2.5">
          <span className="text-xs text-muted tabular-nums">
            Showing {rows.length} of {data.length} records
          </span>
          <WormPagination
            page={pagination.pageIndex + 1}
            totalPages={totalPages}
            onPageChange={(next) => setPagination((p) => ({ ...p, pageIndex: next - 1 }))}
          />
        </div>
      )}
    </div>
  );
}
