import { useState } from "react";
import { motion } from "motion/react";
import { Button } from "@/components/ui/button";
import { Panel, PanelHeader } from "@/components/ui/card";
import { Badge, statusTone } from "@/components/ui/badge";
import { useAuth } from "@/context/auth-context";
import { getSupabase } from "@/lib/supabase/browser";
import { getTodayKolkataDate } from "@/lib/dal/context";
import { formatDate, cn } from "@/lib/utils";

type AttendanceStatus = "present" | "half_day" | "absent" | "leave";

export interface StaffMember {
  id: string;
  employee_code: string;
  full_name: string;
  designation: string;
  is_driver: boolean;
  status: string;
}

export interface AttendanceRow {
  id: string;
  employee_id: string;
  attendance_date: string;
  status: string;
}

export interface LeaveRow {
  id: string;
  employee_id: string;
  leave_type: string;
  start_date: string;
  end_date: string;
  reason: string | null;
  status: string;
  employees: { full_name: string } | null;
}

const ATT_OPTIONS: { value: AttendanceStatus; label: string; activeCls: string; pillCls: string }[] = [
  {
    value: "present",
    label: "Present",
    activeCls: "text-[#1B5E4A] font-semibold",
    pillCls: "border-[#1B5E4A]/40 bg-[#E8F2EE]",
  },
  {
    value: "half_day",
    label: "Half Day",
    activeCls: "text-[#6E5418] font-semibold",
    pillCls: "border-[#6E5418]/40 bg-[#F6F1E2]",
  },
  {
    value: "absent",
    label: "Absent",
    activeCls: "text-[#8A2C23] font-semibold",
    pillCls: "border-[#8A2C23]/40 bg-[#F7EAE8]",
  },
  {
    value: "leave",
    label: "Leave",
    activeCls: "text-blue-700 font-semibold",
    pillCls: "border-blue-700/40 bg-[#EBF2F7]",
  },
];

const LEAVE_LABELS: Record<string, string> = {
  casual: "Casual Leave",
  sick: "Sick Leave",
  earned: "Earned Leave",
  unpaid: "Unpaid Leave",
};

function countDays(start: string, end: string): number {
  const s = new Date(start).getTime();
  const e = new Date(end).getTime();
  if (Number.isNaN(s) || Number.isNaN(e) || e < s) return 1;
  return Math.floor((e - s) / (1000 * 60 * 60 * 24)) + 1;
}

export function AttendanceRollCall({
  employees,
  attendance,
  onChanged,
}: {
  employees: StaffMember[];
  attendance: AttendanceRow[];
  onChanged: () => void;
}) {
  const { ctx } = useAuth();
  const [selectedDate, setSelectedDate] = useState(getTodayKolkataDate());
  // Optimistic map keyed by `${date}:${employeeId}` for 0ms instant UI response
  const [optimistic, setOptimistic] = useState<Record<string, AttendanceStatus>>({});
  const [error, setError] = useState<string | null>(null);

  const activeStaff = employees.filter((e) => e.status === "active");
  const statusByEmp = new Map<string, string>();
  for (const row of attendance) {
    if (row.attendance_date === selectedDate) {
      statusByEmp.set(row.employee_id, row.status);
    }
  }
  for (const emp of activeStaff) {
    const key = `${selectedDate}:${emp.id}`;
    if (optimistic[key]) {
      statusByEmp.set(emp.id, optimistic[key]);
    }
  }

  const presentCount = activeStaff.filter((e) => statusByEmp.get(e.id) === "present").length;
  const halfCount = activeStaff.filter((e) => statusByEmp.get(e.id) === "half_day").length;
  const absentCount = activeStaff.filter((e) => statusByEmp.get(e.id) === "absent").length;
  const leaveCount = activeStaff.filter((e) => statusByEmp.get(e.id) === "leave").length;
  const unmarkedCount = activeStaff.length - presentCount - halfCount - absentCount - leaveCount;

  function markOne(employeeId: string, status: AttendanceStatus) {
    if (!ctx) return;
    const key = `${selectedDate}:${employeeId}`;
    const prevStatus = statusByEmp.get(employeeId);
    if (prevStatus === status) return;

    setError(null);
    setOptimistic((prev) => ({ ...prev, [key]: status }));

    const supabase = getSupabase();
    void supabase
      .from("attendance_records")
      .upsert(
        {
          organization_id: ctx.organizationId,
          employee_id: employeeId,
          attendance_date: selectedDate,
          status,
        },
        { onConflict: "employee_id,attendance_date" }
      )
      .then(({ error: err }) => {
        if (err) {
          setError(err.message);
          setOptimistic((prev) => {
            const copy = { ...prev };
            delete copy[key];
            return copy;
          });
        }
      });
  }

  function markAllPresent() {
    if (!ctx || activeStaff.length === 0) return;
    setError(null);
    const nextPatch: Record<string, AttendanceStatus> = {};
    for (const emp of activeStaff) {
      nextPatch[`${selectedDate}:${emp.id}`] = "present";
    }
    setOptimistic((prev) => ({ ...prev, ...nextPatch }));

    const supabase = getSupabase();
    const rows = activeStaff.map((emp) => ({
      organization_id: ctx.organizationId,
      employee_id: emp.id,
      attendance_date: selectedDate,
      status: "present",
    }));
    void supabase
      .from("attendance_records")
      .upsert(rows, { onConflict: "employee_id,attendance_date" })
      .then(({ error: err }) => {
        if (err) {
          setError(err.message);
          onChanged();
        }
      });
  }

  return (
    <Panel>
      <PanelHeader
        title="Daily Attendance Roll Call"
        description={`${presentCount} Present · ${halfCount} Half Day · ${absentCount} Absent · ${leaveCount} Leave · ${unmarkedCount} Unmarked`}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="date"
              aria-label="Attendance date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="h-9 rounded border border-border bg-surface px-2.5 text-sm text-ink"
            />
            <Button
              type="button"
              size="sm"
              disabled={activeStaff.length === 0}
              onClick={markAllPresent}
            >
              Mark All Present
            </Button>
          </div>
        }
      />

      {error && (
        <div className="border-b border-[#E6C7C3] bg-[#F7EAE8] px-4 py-2 text-xs text-[#8A2C23]">
          {error}
        </div>
      )}

      <div className="divide-y divide-border">
        {activeStaff.length === 0 ? (
          <div className="p-6 text-center text-xs text-muted md:text-sm">
            Add employees or drivers above to mark daily attendance.
          </div>
        ) : (
          activeStaff.map((emp) => {
            const current = statusByEmp.get(emp.id);
            return (
              <div
                key={emp.id}
                className="flex flex-col gap-2.5 px-4 py-3 sm:flex-row sm:items-center sm:justify-between md:px-5"
              >
                <div>
                  <div className="text-sm font-semibold text-ink">{emp.full_name}</div>
                  <div className="text-xs text-muted">
                    {emp.designation}
                    {emp.is_driver ? " · Driver" : ""}
                  </div>
                </div>

                <div className="grid grid-cols-4 gap-1 rounded-md border border-border bg-canvas p-1 sm:flex sm:items-center">
                  {ATT_OPTIONS.map((opt) => {
                    const selected = current === opt.value;
                    return (
                      <motion.button
                        key={opt.value}
                        type="button"
                        whileTap={{ scale: 0.96 }}
                        onClick={() => markOne(emp.id, opt.value)}
                        className={cn(
                          "relative min-h-[36px] rounded px-2.5 py-1.5 text-xs transition-colors sm:min-h-[32px] sm:px-3 md:text-[13px]",
                          selected ? opt.activeCls : "text-muted hover:text-ink"
                        )}
                      >
                        {selected && (
                          <motion.span
                            layoutId={`att-pill-${selectedDate}-${emp.id}`}
                            transition={{ type: "spring", stiffness: 520, damping: 36 }}
                            className={cn(
                              "absolute inset-0 rounded border shadow-2xs",
                              opt.pillCls
                            )}
                          />
                        )}
                        <span className="relative z-10">{opt.label}</span>
                      </motion.button>
                    );
                  })}
                </div>
              </div>
            );
          })
        )}
      </div>
    </Panel>
  );
}

export function LeaveRequestsBoard({
  employees,
  leaves,
  onChanged,
}: {
  employees: StaffMember[];
  leaves: LeaveRow[];
  onChanged: () => void;
}) {
  const { ctx } = useAuth();
  const [showForm, setShowForm] = useState(false);
  const [employeeId, setEmployeeId] = useState(employees[0]?.id ?? "");
  const [leaveType, setLeaveType] = useState<"casual" | "sick" | "earned" | "unpaid">("casual");
  const [startDate, setStartDate] = useState(getTodayKolkataDate());
  const [endDate, setEndDate] = useState(getTodayKolkataDate());
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [optimisticStatus, setOptimisticStatus] = useState<Record<string, "approved" | "rejected">>({});
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!ctx) return;
    const empId = employeeId || employees[0]?.id || "";
    if (!empId) return setError("Select an employee first.");
    setSaving(true);
    setError(null);
    const supabase = getSupabase();
    const { error: err } = await supabase.from("leave_requests").insert({
      organization_id: ctx.organizationId,
      employee_id: empId,
      leave_type: leaveType,
      start_date: startDate,
      end_date: endDate < startDate ? startDate : endDate,
      reason: reason.trim() || null,
      status: "pending",
    });
    setSaving(false);
    if (err) {
      setError(err.message);
      return;
    }
    setReason("");
    setShowForm(false);
    onChanged();
  }

  function updateLeaveStatus(leaveId: string, nextStatus: "approved" | "rejected") {
    if (!ctx) return;
    setError(null);
    setOptimisticStatus((prev) => ({ ...prev, [leaveId]: nextStatus }));
    const supabase = getSupabase();
    void supabase
      .from("leave_requests")
      .update({ status: nextStatus, reviewed_by: ctx.userId })
      .eq("id", leaveId)
      .eq("organization_id", ctx.organizationId)
      .then(({ error: err }) => {
        if (err) {
          setError(err.message);
          setOptimisticStatus((prev) => {
            const copy = { ...prev };
            delete copy[leaveId];
            return copy;
          });
        }
      });
  }

  return (
    <Panel>
      <PanelHeader
        title="Leave Requests"
        description="Apply for leave and approve or reject in one click"
        action={
          <Button
            type="button"
            size="sm"
            variant={showForm ? "secondary" : "primary"}
            onClick={() => setShowForm((v) => !v)}
          >
            {showForm ? "Close" : "+ Request Leave"}
          </Button>
        }
      />

      {error && (
        <div className="border-b border-[#E6C7C3] bg-[#F7EAE8] px-4 py-2 text-xs text-[#8A2C23]">
          {error}
        </div>
      )}

      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="grid grid-cols-1 gap-3 border-b border-border bg-canvas p-4 sm:grid-cols-5 sm:items-end"
        >
          <div>
            <label htmlFor="lv-emp-b" className="mb-1 block text-xs font-medium text-ink">
              Employee *
            </label>
            <select
              id="lv-emp-b"
              required
              value={employeeId || employees[0]?.id || ""}
              onChange={(e) => setEmployeeId(e.target.value)}
              className="h-10 w-full rounded border border-border bg-surface px-2.5 text-sm"
            >
              {employees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.full_name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="lv-type-b" className="mb-1 block text-xs font-medium text-ink">
              Leave Type
            </label>
            <select
              id="lv-type-b"
              value={leaveType}
              onChange={(e) => setLeaveType(e.target.value as typeof leaveType)}
              className="h-10 w-full rounded border border-border bg-surface px-2.5 text-sm"
            >
              <option value="casual">Casual Leave</option>
              <option value="sick">Sick Leave</option>
              <option value="earned">Earned Leave</option>
              <option value="unpaid">Unpaid Leave</option>
            </select>
          </div>
          <div>
            <label htmlFor="lv-start-b" className="mb-1 block text-xs font-medium text-ink">
              From Date *
            </label>
            <input
              id="lv-start-b"
              type="date"
              required
              value={startDate}
              onChange={(e) => {
                setStartDate(e.target.value);
                if (endDate < e.target.value) setEndDate(e.target.value);
              }}
              className="h-10 w-full rounded border border-border bg-surface px-2.5 text-sm"
            />
          </div>
          <div>
            <label htmlFor="lv-end-b" className="mb-1 block text-xs font-medium text-ink">
              To Date *
            </label>
            <input
              id="lv-end-b"
              type="date"
              required
              min={startDate}
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="h-10 w-full rounded border border-border bg-surface px-2.5 text-sm"
            />
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              aria-label="Leave reason"
              placeholder="Reason (optional)"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="h-10 min-w-0 flex-1 rounded border border-border bg-surface px-2.5 text-sm"
            />
            <Button type="submit" size="sm" className="h-10 shrink-0" disabled={saving}>
              {saving ? "Saving..." : "Submit"}
            </Button>
          </div>
        </form>
      )}

      <div className="divide-y divide-border">
        {leaves.length === 0 ? (
          <div className="p-6 text-center text-xs text-muted md:text-sm">
            No leave requests yet.
          </div>
        ) : (
          leaves.map((lv) => {
            const days = countDays(lv.start_date, lv.end_date);
            const effectiveStatus = optimisticStatus[lv.id] ?? lv.status;
            return (
              <div
                key={lv.id}
                className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between md:px-5"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2 text-xs md:text-sm">
                    <span className="font-semibold text-ink">
                      {lv.employees?.full_name ?? "Employee"}
                    </span>
                    <span className="text-muted">· {LEAVE_LABELS[lv.leave_type] ?? lv.leave_type}</span>
                    <Badge tone={statusTone(effectiveStatus)}>{effectiveStatus}</Badge>
                  </div>
                  <div className="mt-0.5 text-xs text-muted">
                    {formatDate(lv.start_date)}
                    {lv.end_date !== lv.start_date ? ` – ${formatDate(lv.end_date)}` : ""} ·{" "}
                    {days} {days === 1 ? "day" : "days"}
                    {lv.reason ? ` · "${lv.reason}"` : ""}
                  </div>
                </div>

                {effectiveStatus === "pending" && (
                  <div className="flex items-center gap-2">
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.96 }}
                      onClick={() => updateLeaveStatus(lv.id, "approved")}
                      className="rounded border border-[#C5DED4] bg-[#E8F2EE] px-3 py-1.5 text-xs font-semibold text-[#1B5E4A] hover:bg-[#D5E9E0]"
                    >
                      Approve
                    </motion.button>
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.96 }}
                      onClick={() => updateLeaveStatus(lv.id, "rejected")}
                      className="rounded border border-[#E6C7C3] bg-[#F7EAE8] px-3 py-1.5 text-xs font-semibold text-[#8A2C23] hover:bg-[#F0D9D5]"
                    >
                      Reject
                    </motion.button>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </Panel>
  );
}
