"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "motion/react";
import {
  ChevronRightIcon,
  MoreVerticalIcon,
  PlusIcon,
  SearchIcon,
  CloseIcon,
  ArrowLeftIcon,
} from "@/components/icons/inaivo-icons";
import * as ContextMenuPrimitive from "@radix-ui/react-context-menu";
import { cn } from "@/lib/utils";

/** 4. Radial Menu — quick actions for creating trip, order, expense, or invoice (with accessible list fallback) */
export function QuickActionRadialMenu({
  actions,
}: {
  actions: { label: string; href?: string; onClick?: () => void; icon: ReactNode }[];
}) {
  const [open, setOpen] = useState(false);

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label="Quick create menu"
        className="inline-flex h-8 items-center gap-1.5 rounded-md bg-[#104477] px-3 text-xs font-medium text-white hover:bg-[#0B3258] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#104477]"
      >
        <motion.span animate={{ rotate: open ? 45 : 0 }} transition={{ duration: 0.16 }}>
          <PlusIcon className="h-3.5 w-3.5" />
        </motion.span>
        <span>Quick Create</span>
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, scale: 0.92, y: -4 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.92, y: -4 }}
            transition={{ duration: 0.16 }}
            role="menu"
            className="absolute right-0 top-10 z-50 w-52 rounded-md border border-[#E2E5E0] bg-white p-1.5 shadow-sm"
          >
            {actions.map((action, idx) => (
              <motion.div
                key={action.label}
                initial={{ opacity: 0, x: -6 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: idx * 0.03, duration: 0.15 }}
              >
                {action.onClick ? (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setOpen(false);
                      action.onClick?.();
                    }}
                    className="flex w-full items-center gap-2 rounded px-2.5 py-2 text-left text-xs font-medium text-[#202321] hover:bg-[#F6F6F3]"
                  >
                    <span className="text-[#104477]">{action.icon}</span>
                    <span>{action.label}</span>
                  </button>
                ) : (
                  <Link
                    to={action.href ?? "#"}
                    role="menuitem"
                    onClick={() => setOpen(false)}
                    className="flex items-center gap-2 rounded px-2.5 py-2 text-xs font-medium text-[#202321] hover:bg-[#F6F6F3]"
                  >
                    <span className="text-[#104477]">{action.icon}</span>
                    <span>{action.label}</span>
                  </Link>
                )}
              </motion.div>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** 5. Cascade Dropdown — animated dependent selections */
export function CascadeSelect({
  label,
  value,
  onChange,
  options,
  placeholder = "Select...",
  disabled,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string; meta?: string }[];
  placeholder?: string;
  disabled?: boolean;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.16 }}
      className="space-y-1"
    >
      <label className="block text-xs font-medium text-[#202321]">{label}</label>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
        className="h-9 w-full rounded-md border border-[#E2E5E0] bg-white px-2.5 text-sm text-[#202321] focus:border-[#365D4D] focus:outline-none disabled:bg-[#F6F6F3] disabled:text-[#717873]"
      >
        <option value="">{placeholder}</option>
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.meta ? `${opt.label} (${opt.meta})` : opt.label}
          </option>
        ))}
      </select>
    </motion.div>
  );
}

/** 6. Breadcrumb Expand — expands collapsed middle breadcrumb paths */
export function BreadcrumbBar({
  items,
}: {
  items: { label: string; href?: string }[];
}) {
  const [expanded, setExpanded] = useState(false);
  const shouldCollapse = items.length > 3 && !expanded;
  const visibleItems = shouldCollapse
    ? [items[0]!, { label: "…" }, items[items.length - 1]!]
    : items;

  return (
    <nav aria-label="Breadcrumb" className="flex items-center gap-1 text-xs text-[#717873]">
      {visibleItems.map((item, idx) => (
        <motion.span
          key={`${item.label}-${idx}`}
          layout
          className="inline-flex items-center gap-1"
        >
          {idx > 0 && <ChevronRightIcon className="h-3.5 w-3.5 text-[#7E8A9A]" />}
          {item.label === "…" ? (
            <button
              type="button"
              onClick={() => setExpanded(true)}
              className="rounded px-1 py-0.5 hover:bg-[#EFEFE9] hover:text-[#202321]"
              aria-label="Expand breadcrumb path"
            >
              …
            </button>
          ) : item.href ? (
            <Link to={item.href} className="hover:text-[#202321]">
              {item.label}
            </Link>
          ) : (
            <span className="font-medium text-[#202321]">{item.label}</span>
          )}
        </motion.span>
      ))}
    </nav>
  );
}

/** 7. Bottom Sheet Menu — mobile filters, navigation, and contextual actions */
export function BottomSheet({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
}) {
  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-end justify-center md:items-center">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-[#202321]/30"
          />
          <motion.div
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={{ type: "spring", stiffness: 380, damping: 36 }}
            role="dialog"
            aria-modal="true"
            aria-label={title}
            className="relative z-10 w-full max-w-lg rounded-t-lg border border-[#E2E5E0] bg-white p-4 md:rounded-lg"
          >
            <div className="mb-3 flex items-center justify-between border-b border-[#E2E5E0] pb-2">
              <h2 className="text-sm font-semibold text-[#202321]">{title}</h2>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="rounded p-1 text-[#717873] hover:bg-[#F6F6F3]"
              >
                <CloseIcon className="h-4 w-4" />
              </button>
            </div>
            {children}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

/** 8. 3D Flip Menu — secondary quick-information surface (never hides essential actions) */
export function FlipInfoCard({
  front,
  back,
  className,
}: {
  front: ReactNode;
  back: ReactNode;
  className?: string;
}) {
  const [flipped, setFlipped] = useState(false);

  return (
    <div className={cn("relative [perspective:900px]", className)}>
      <motion.div
        animate={{ rotateY: flipped ? 180 : 0 }}
        transition={{ duration: 0.35 }}
        className="relative w-full [transform-style:preserve-3d]"
      >
        <div className="rounded-md border border-[#E2E5E0] bg-white p-3 [backface-visibility:hidden]">
          {front}
          <button
            type="button"
            onClick={() => setFlipped(true)}
            className="mt-2 text-xs font-medium text-[#365D4D] hover:underline"
          >
            View breakdown
          </button>
        </div>
        <div className="absolute inset-0 rounded-md border border-[#E2E5E0] bg-[#F6F6F3] p-3 [backface-visibility:hidden] [transform:rotateY(180deg)]">
          {back}
          <button
            type="button"
            onClick={() => setFlipped(false)}
            className="mt-2 text-xs font-medium text-[#365D4D] hover:underline"
          >
            Back to summary
          </button>
        </div>
      </motion.div>
    </div>
  );
}

/** 9. Context Menu — right-click contextual actions for table rows */
export function RecordContextMenu({
  items,
  children,
}: {
  items: { label: string; onSelect: () => void; danger?: boolean }[];
  children: ReactNode;
}) {
  return (
    <ContextMenuPrimitive.Root>
      <ContextMenuPrimitive.Trigger asChild>{children}</ContextMenuPrimitive.Trigger>
      <ContextMenuPrimitive.Portal>
        <ContextMenuPrimitive.Content className="z-50 min-w-[160px] rounded-md border border-[#E2E5E0] bg-white p-1 shadow-sm">
          {items.map((item) => (
            <ContextMenuPrimitive.Item
              key={item.label}
              onSelect={item.onSelect}
              className={cn(
                "cursor-pointer rounded px-2.5 py-1.5 text-xs font-medium outline-none focus:bg-[#F6F6F3]",
                item.danger ? "text-[#8A2C23]" : "text-[#202321]"
              )}
            >
              {item.label}
            </ContextMenuPrimitive.Item>
          ))}
        </ContextMenuPrimitive.Content>
      </ContextMenuPrimitive.Portal>
    </ContextMenuPrimitive.Root>
  );
}

/** 10. Command Palette — global Ctrl+K / Cmd+K search and quick navigation */
export function CommandPalette({
  commands,
}: {
  commands: { label: string; section: string; href: string }[];
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const navigate = useNavigate();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((v) => !v);
      } else if (e.key === "Escape") {
        setOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const filtered = commands.filter(
    (c) =>
      c.label.toLowerCase().includes(query.toLowerCase()) ||
      c.section.toLowerCase().includes(query.toLowerCase())
  );

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Search or jump to page"
        className="flex h-9 w-9 items-center justify-center gap-2 rounded-md border border-white/15 bg-white/10 text-xs text-white hover:bg-white/20 md:h-9 md:w-auto md:border-border md:bg-canvas md:px-3 md:text-muted md:hover:border-[#C4CDD8] md:hover:bg-canvas/80 md:hover:text-ink"
      >
        <SearchIcon className="h-4 w-4 shrink-0" />
        <span className="hidden md:inline">Search or jump to...</span>
        <kbd className="hidden rounded border border-border bg-white px-1.5 py-0.5 text-[10px] font-medium text-muted md:inline">
          Ctrl K
        </kbd>
      </button>

      <AnimatePresence>
        {open && (
          <div className="fixed inset-0 z-50 flex items-start justify-center pt-20">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setOpen(false)}
              className="fixed inset-0 bg-[#202321]/30"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.97, y: -8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: -8 }}
              transition={{ duration: 0.15 }}
              role="dialog"
              aria-modal="true"
              aria-label="Command palette"
              className="relative z-10 w-full max-w-lg overflow-hidden rounded-md border border-[#E2E5E0] bg-white shadow-md"
            >
              <div className="flex items-center border-b border-[#E2E5E0] px-3">
                <SearchIcon className="h-4 w-4 text-[#5B6778]" />
                <input
                  autoFocus
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Type a page or action..."
                  className="h-10 w-full bg-transparent px-2.5 text-sm text-[#202321] placeholder:text-[#939A95] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Close command palette"
                  className="text-[#717873] hover:text-[#202321]"
                >
                  <CloseIcon className="h-4 w-4" />
                </button>
              </div>
              <div className="max-h-72 overflow-y-auto p-1.5">
                {filtered.length === 0 ? (
                  <p className="px-3 py-6 text-center text-xs text-[#717873]">No matching destinations.</p>
                ) : (
                  filtered.map((item) => (
                    <button
                      key={item.href}
                      type="button"
                      onClick={() => {
                        setOpen(false);
                        setQuery("");
                        navigate(item.href);
                      }}
                      className="flex w-full items-center justify-between rounded px-2.5 py-2 text-left text-xs hover:bg-[#F6F6F3]"
                    >
                      <span className="font-medium text-[#202321]">{item.label}</span>
                      <span className="text-[#717873]">{item.section}</span>
                    </button>
                  ))
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}

/** 14. Drill-down Menu — hierarchical navigation through related business data */
export interface DrillNode {
  id: string;
  label: string;
  href?: string;
  children?: DrillNode[];
}

export function DrillDownMenu({ rootItems }: { rootItems: DrillNode[] }) {
  const [stack, setStack] = useState<{ title: string; items: DrillNode[] }[]>([
    { title: "Categories", items: rootItems },
  ]);
  const current = stack[stack.length - 1]!;

  return (
    <div className="rounded-md border border-[#E2E5E0] bg-white p-2">
      <div className="mb-1.5 flex items-center gap-2 border-b border-[#E2E5E0] pb-1.5">
        {stack.length > 1 && (
          <button
            type="button"
            onClick={() => setStack((s) => s.slice(0, -1))}
            className="rounded p-1 text-[#717873] hover:bg-[#F6F6F3]"
            aria-label="Back"
          >
            <ArrowLeftIcon className="h-3.5 w-3.5" />
          </button>
        )}
        <span className="text-xs font-semibold text-[#202321]">{current.title}</span>
      </div>
      <AnimatePresence mode="wait">
        <motion.div
          key={current.title}
          initial={{ opacity: 0, x: 8 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -8 }}
          transition={{ duration: 0.14 }}
          className="space-y-0.5"
        >
          {current.items.map((node) =>
            node.children && node.children.length > 0 ? (
              <button
                key={node.id}
                type="button"
                onClick={() => setStack((s) => [...s, { title: node.label, items: node.children! }])}
                className="flex w-full items-center justify-between rounded px-2 py-1.5 text-left text-xs font-medium text-[#202321] hover:bg-[#F6F6F3]"
              >
                <span>{node.label}</span>
                <ChevronRightIcon className="h-3.5 w-3.5 text-[#5B6778]" />
              </button>
            ) : (
              <Link
                key={node.id}
                to={node.href ?? "#"}
                className="block rounded px-2 py-1.5 text-xs text-[#202321] hover:bg-[#F6F6F3]"
              >
                {node.label}
              </Link>
            )
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

/** 18. Kebab Pop — animated three-dot contextual action menu */
export function KebabMenu({
  actions,
}: {
  actions: { label: string; onClick: () => void; danger?: boolean }[];
}) {
  const [open, setOpen] = useState(false);

  return (
    <div className="relative inline-block">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Row actions"
        aria-expanded={open}
        className="flex h-7 w-7 items-center justify-center rounded text-[#717873] hover:bg-[#EFEFE9] hover:text-[#202321]"
      >
        <MoreVerticalIcon className="h-3.5 w-3.5" />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, scale: 0.92, y: -4 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.92, y: -4 }}
            transition={{ duration: 0.13 }}
            className="absolute right-0 top-8 z-40 min-w-[150px] rounded-md border border-[#E2E5E0] bg-white p-1 shadow-sm"
          >
            {actions.map((act) => (
              <button
                key={act.label}
                type="button"
                onClick={() => {
                  setOpen(false);
                  act.onClick();
                }}
                className={cn(
                  "block w-full rounded px-2.5 py-1.5 text-left text-xs font-medium hover:bg-[#F6F6F3]",
                  act.danger ? "text-[#8A2C23]" : "text-[#202321]"
                )}
              >
                {act.label}
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
