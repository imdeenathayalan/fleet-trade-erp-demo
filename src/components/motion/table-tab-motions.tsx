"use client";

import type { ReactNode } from "react";
import { motion } from "motion/react";
import { CloseIcon } from "@/components/icons/inaivo-icons";
import { cn } from "@/lib/utils";

/** 11. Label Tab Expand — segmented tab control expanding active label */
export function LabelTabGroup({
  tabs,
  activeId,
  onChange,
}: {
  tabs: { id: string; label: string; icon?: ReactNode }[];
  activeId: string;
  onChange: (id: string) => void;
}) {
  return (
    <div
      role="tablist"
      className="inline-flex items-center gap-1 rounded-md border border-[#E2E5E0] bg-[#F6F6F3] p-1"
    >
      {tabs.map((tab) => {
        const active = tab.id === activeId;
        return (
          <button
            key={tab.id}
            role="tab"
            type="button"
            aria-selected={active}
            onClick={() => onChange(tab.id)}
            className={cn(
              "relative flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-medium transition-colors",
              active ? "text-[#202321]" : "text-[#717873] hover:text-[#202321]"
            )}
          >
            {active && (
              <motion.span
                layoutId="label-tab-bg"
                transition={{ type: "spring", stiffness: 450, damping: 35 }}
                className="absolute inset-0 rounded bg-white shadow-2xs"
              />
            )}
            <span className="relative z-10 flex items-center gap-1.5">
              {tab.icon}
              <span>{tab.label}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** 15. Worm Pagination — smooth pagination indicator for data tables */
export function WormPagination({
  page,
  totalPages,
  onPageChange,
}: {
  page: number;
  totalPages: number;
  onPageChange: (nextPage: number) => void;
}) {
  if (totalPages <= 1) return null;

  const pages = Array.from({ length: Math.min(totalPages, 7) }, (_, i) => i + 1);

  return (
    <div className="flex items-center gap-1" aria-label="Pagination">
      <button
        type="button"
        disabled={page <= 1}
        onClick={() => onPageChange(page - 1)}
        className="rounded border border-[#E2E5E0] bg-white px-2 py-1 text-xs text-[#202321] disabled:opacity-40"
      >
        Prev
      </button>
      <div className="flex items-center gap-1">
        {pages.map((p) => {
          const active = p === page;
          return (
            <button
              key={p}
              type="button"
              onClick={() => onPageChange(p)}
              className={cn(
                "relative h-7 min-w-[28px] rounded px-2 text-xs font-medium tabular-nums",
                active ? "text-white" : "text-[#717873] hover:bg-[#EFEFE9]"
              )}
            >
              {active && (
                <motion.span
                  layoutId="worm-pagination-pill"
                  transition={{ type: "spring", stiffness: 420, damping: 32 }}
                  className="absolute inset-0 rounded bg-[#104477]"
                />
              )}
              <span className="relative z-10">{p}</span>
            </button>
          );
        })}
      </div>
      <button
        type="button"
        disabled={page >= totalPages}
        onClick={() => onPageChange(page + 1)}
        className="rounded border border-[#E2E5E0] bg-white px-2 py-1 text-xs text-[#202321] disabled:opacity-40"
      >
        Next
      </button>
    </div>
  );
}

/** 19. Swipe Tabs — touch-friendly mobile tab navigation */
export function SwipeTabs({
  tabs,
  activeId,
  onChange,
}: {
  tabs: { id: string; label: string }[];
  activeId: string;
  onChange: (id: string) => void;
}) {
  return (
    <motion.div
      drag="x"
      dragConstraints={{ left: 0, right: 0 }}
      dragElastic={0.12}
      onDragEnd={(_, info) => {
        const idx = tabs.findIndex((t) => t.id === activeId);
        if (info.offset.x < -40 && idx < tabs.length - 1) {
          onChange(tabs[idx + 1]!.id);
        } else if (info.offset.x > 40 && idx > 0) {
          onChange(tabs[idx - 1]!.id);
        }
      }}
      className="flex items-center gap-1 overflow-x-auto border-b border-[#E2E5E0] pb-1"
    >
      {tabs.map((tab) => {
        const active = tab.id === activeId;
        return (
          <button
            key={tab.id}
            type="button"
            onClick={() => onChange(tab.id)}
            className={cn(
              "relative whitespace-nowrap px-3 py-1.5 text-xs font-medium",
              active ? "text-[#104477]" : "text-[#5B6778]"
            )}
          >
            {tab.label}
            {active && (
              <motion.span
                layoutId="swipe-tab-underline"
                className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#104477]"
              />
            )}
          </button>
        );
      })}
    </motion.div>
  );
}

/** 20. Chip Scroller — smooth horizontal scrolling of active filters */
export function FilterChipScroller({
  chips,
  onRemove,
}: {
  chips: { id: string; label: string }[];
  onRemove: (id: string) => void;
}) {
  if (chips.length === 0) return null;

  return (
    <div className="flex items-center gap-1.5 overflow-x-auto py-1">
      {chips.map((chip) => (
        <motion.span
          key={chip.id}
          initial={{ opacity: 0, scale: 0.92 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.92 }}
          className="inline-flex shrink-0 items-center gap-1 rounded border border-[#E2E5E0] bg-white px-2 py-0.5 text-xs text-[#202321]"
        >
          <span>{chip.label}</span>
          <button
            type="button"
            onClick={() => onRemove(chip.id)}
            aria-label={`Remove ${chip.label} filter`}
            className="text-[#717873] hover:text-[#202321]"
          >
            <CloseIcon className="h-3 w-3" />
          </button>
        </motion.span>
      ))}
    </div>
  );
}
