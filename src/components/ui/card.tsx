import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { cn } from "@/lib/utils";

export function Panel({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("rounded-md border border-[#E2E5E0] bg-white", className)}>
      {children}
    </div>
  );
}

export function PanelHeader({
  title,
  description,
  action,
  className,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E5E0] px-4 py-3 md:px-5 md:py-4",
        className
      )}
    >
      <div>
        <h2 className="text-sm font-semibold text-[#202321] md:text-base">{title}</h2>
        {description && <p className="text-xs text-[#717873] md:text-[13px]">{description}</p>}
      </div>
      {action}
    </div>
  );
}

export function StatMetric({
  label,
  value,
  sublabel,
  href,
}: {
  label: string;
  value: string | number;
  sublabel?: string;
  href?: string;
}) {
  const content = (
    <>
      <div className="text-xs font-medium text-[#717873] md:text-[13px]">{label}</div>
      <div className="mt-1 text-xl font-semibold tracking-tight text-[#202321] tabular-nums md:text-2xl">
        {value}
      </div>
      {sublabel && <div className="mt-0.5 text-[11px] text-[#717873] md:text-xs">{sublabel}</div>}
    </>
  );

  if (href) {
    return (
      <Link
        to={href}
        className="block rounded-md border border-[#E2E5E0] bg-white px-4 py-3 transition-colors hover:border-blue-700/45 hover:bg-[#F9FBFD] md:px-5 md:py-4"
      >
        {content}
      </Link>
    );
  }

  return (
    <div className="rounded-md border border-[#E2E5E0] bg-white px-4 py-3 md:px-5 md:py-4">
      {content}
    </div>
  );
}
