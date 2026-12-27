import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

type BadgeTone = "neutral" | "success" | "warning" | "danger";

const toneStyles: Record<BadgeTone, string> = {
  neutral: "bg-[#EDF1F5] text-[#0F172A] border-[#DDE3EA]",
  success: "bg-[#E8F2EE] text-[#1B5E4A] border-[#C5DED4]",
  warning: "bg-[#F6F1E2] text-[#6E5418] border-[#E4D8B8]",
  danger: "bg-[#F7EAE8] text-[#8A2C23] border-[#E6C7C3]",
};

const STATUS_LABELS: Record<string, string> = {
  draft: "Draft",
  assigned: "Assigned",
  in_progress: "In Progress",
  delivered: "Delivered",
  cancelled: "Cancelled",
  pending: "Pending",
  submitted: "Submitted",
  verified: "Verified",
  rejected: "Rejected",
  not_billed: "Unbilled",
  partially_billed: "Part Billed",
  fully_billed: "Billed",
  unpaid: "Unpaid",
  partially_paid: "Part Paid",
  paid: "Paid",
  overdue: "Overdue",
  posted: "Posted",
  reversed: "Reversed",
  approved: "Approved",
  not_required: "No Approval",
  available: "Available",
  on_trip: "On Trip",
  maintenance: "Maintenance",
  active: "Enabled",
  inactive: "Disabled",
  suspended: "Suspended",
  archived: "Archived",
  present: "Present",
  absent: "Absent",
  half_day: "Half Day",
  open: "Open",
  completed: "Completed",
  in_review: "In Review",
  scheduled: "Scheduled",
};

export function formatStatusLabel(status: string): string {
  return STATUS_LABELS[status] ?? status;
}

export function Badge({
  children,
  tone = "neutral",
  className,
}: {
  children: ReactNode;
  tone?: BadgeTone;
  className?: string;
}) {
  const display = typeof children === "string" ? formatStatusLabel(children) : children;
  return (
    <span
      className={cn(
        "inline-flex items-center rounded border px-1.5 py-0.5 text-[11px] font-medium leading-tight md:px-2 md:text-xs",
        toneStyles[tone],
        className
      )}
    >
      {display}
    </span>
  );
}

export function statusTone(status: string): BadgeTone {
  switch (status) {
    case "delivered":
    case "verified":
    case "approved":
    case "paid":
    case "posted":
    case "fully_billed":
    case "available":
    case "active":
    case "present":
      return "success";
    case "in_progress":
    case "assigned":
    case "submitted":
    case "partially_billed":
    case "partially_paid":
    case "pending":
    case "on_trip":
    case "half_day":
      return "warning";
    case "cancelled":
    case "rejected":
    case "overdue":
    case "reversed":
    case "maintenance":
    case "absent":
      return "danger";
    default:
      return "neutral";
  }
}
