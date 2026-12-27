"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { motion, useScroll, useMotionValueEvent } from "motion/react";
import { cn } from "@/lib/utils";

/** 1. Hamburger to X — animated mobile navigation toggle */
export function MobileNavToggle({
  open,
  onToggle,
  className,
}: {
  open: boolean;
  onToggle: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={open ? "Close navigation menu" : "Open navigation menu"}
      aria-expanded={open}
      className={cn(
        "relative flex h-10 w-10 items-center justify-center rounded-md border border-border bg-surface text-ink hover:bg-canvas",
        className,
      )}
    >
      <div className="flex h-4 w-4 flex-col justify-between">
        <motion.span
          animate={open ? { rotate: 45, y: 7 } : { rotate: 0, y: 0 }}
          transition={{ duration: 0.18 }}
          className="block h-0.5 w-4 origin-center rounded-full bg-current"
        />
        <motion.span
          animate={open ? { opacity: 0, scaleX: 0 } : { opacity: 1, scaleX: 1 }}
          transition={{ duration: 0.14 }}
          className="block h-0.5 w-4 rounded-full bg-current"
        />
        <motion.span
          animate={open ? { rotate: -45, y: -7 } : { rotate: 0, y: 0 }}
          transition={{ duration: 0.18 }}
          className="block h-0.5 w-4 origin-center rounded-full bg-current"
        />
      </div>
    </button>
  );
}

/** 16. Bouncy Tab Icons — restrained micro-interaction on nav icons */
export function NavIconButton({
  active,
  children,
}: {
  active?: boolean;
  children: ReactNode;
}) {
  return (
    <motion.span
      animate={active ? { scale: [1, 1.12, 1] } : { scale: 1 }}
      whileHover={{ scale: 1.06 }}
      whileTap={{ scale: 0.94 }}
      transition={{ duration: 0.2 }}
      className="inline-flex items-center justify-center"
    >
      {children}
    </motion.span>
  );
}

/** 17. Side Rail Marker — smooth active navigation indicator */
export function SidebarNavItem({
  href,
  label,
  icon,
  active,
  collapsed,
  onClick,
}: {
  href: string;
  label: string;
  icon: ReactNode;
  active: boolean;
  collapsed?: boolean;
  onClick?: () => void;
}) {
  return (
    <Link
      to={href}
      onClick={onClick}
      className={cn(
        "group relative flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm font-medium transition-colors",
        active
          ? "bg-white/10 text-white"
          : "text-white/75 hover:bg-white/5 hover:text-white",
      )}
      title={collapsed ? label : undefined}
    >
      {active && (
        <motion.span
          layoutId="sidebar-rail-marker"
          transition={{ type: "spring", stiffness: 450, damping: 35 }}
          className="absolute left-0 top-1.5 bottom-1.5 w-0.5 rounded-r bg-teal-300"
        />
      )}
      <NavIconButton active={active}>{icon}</NavIconButton>
      {!collapsed && <span className="truncate">{label}</span>}
    </Link>
  );
}

export interface BottomTabItem {
  href: string;
  label: string;
  icon: ReactNode;
}

/** 2. Bubble Tab Bar — mobile bottom navigation with sliding active bubble */
export function MobileBubbleTabBar({
  items,
  activePath,
}: {
  items: BottomTabItem[];
  activePath: string;
}) {
  return (
    <nav
      aria-label="Mobile primary navigation"
      className="safe-bottom fixed bottom-0 left-0 right-0 z-40 flex items-center justify-around border-t border-border bg-surface px-2 py-1.5 md:hidden"
    >
      {items.map((item) => {
        const active = activePath === item.href || activePath.startsWith(`${item.href}/`);
        return (
          <Link
            key={item.href}
            to={item.href}
            className={cn(
              "relative flex min-w-[56px] touch-manipulation flex-col items-center gap-0.5 rounded-md px-2.5 py-1.5 text-[11px] font-medium transition-transform active:scale-95",
              active ? "text-[#104477]" : "text-[#5B6778]"
            )}
          >
            {active && (
              <motion.span
                layoutId="mobile-bubble-tab"
                transition={{ type: "spring", stiffness: 420, damping: 32 }}
                className="pointer-events-none absolute inset-0 z-0 rounded-md bg-[#EBF2F7]"
              />
            )}
            <span className="relative z-10 flex flex-col items-center gap-0.5">
              <NavIconButton active={active}>{item.icon}</NavIconButton>
              <span className="truncate">{item.label}</span>
            </span>
          </Link>
        );
      })}
    </nav>
  );
}

/** 12. Hide-on-Scroll Bar — context-aware mobile header behavior */
export function HideOnScrollHeader({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  const { scrollY } = useScroll();
  const [hidden, setHidden] = useState(false);
  const lastY = useRef(0);

  useMotionValueEvent(scrollY, "change", (latest) => {
    const diff = latest - lastY.current;
    if (latest > 64 && diff > 6) {
      setHidden(true);
    } else if (diff < -6 || latest <= 32) {
      setHidden(false);
    }
    lastY.current = latest;
  });

  return (
    <motion.header
      animate={{ y: hidden ? "-100%" : "0%" }}
      transition={{ duration: 0.2, ease: "easeOut" }}
      className={cn(
        "sticky top-0 z-30 border-b border-[#E2E5E0] bg-white",
        className
      )}
    >
      {children}
    </motion.header>
  );
}

/** 13. Dock Magnify — subtle desktop quick-access dock */
export function QuickAccessDock({
  items,
}: {
  items: { label: string; href: string; icon: ReactNode }[];
}) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  useEffect(() => {
    return () => setHoveredIdx(null);
  }, []);

  return (
    <div
      aria-label="Quick access dock"
      className="hidden items-center gap-1 rounded-md border border-[#E2E5E0] bg-[#F6F6F3] px-1.5 py-1 lg:flex"
      onMouseLeave={() => setHoveredIdx(null)}
    >
      {items.map((item, idx) => {
        const dist = hoveredIdx === null ? 99 : Math.abs(hoveredIdx - idx);
        const scale = dist === 0 ? 1.14 : dist === 1 ? 1.05 : 1;
        return (
          <motion.div
            key={item.href}
            animate={{ scale }}
            transition={{ type: "spring", stiffness: 450, damping: 28 }}
            onMouseEnter={() => setHoveredIdx(idx)}
          >
            <Link
              to={item.href}
              title={item.label}
              aria-label={item.label}
              className="flex h-7 w-7 items-center justify-center rounded text-[#717873] hover:bg-white hover:text-[#202321]"
            >
              {item.icon}
            </Link>
          </motion.div>
        );
      })}
    </div>
  );
}
