import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/context/auth-context";
import { getSupabase } from "@/lib/supabase/browser";
import { Panel, PanelHeader, StatMetric } from "@/components/ui/card";
import { Badge, statusTone } from "@/components/ui/badge";
import { PeopleActions } from "@/components/people/people-actions";
import {
  AttendanceRollCall,
  LeaveRequestsBoard,
  type AttendanceRow,
  type LeaveRow,
  type StaffMember,
} from "@/components/people/attendance-leave-board";
import { formatCurrency, formatDate } from "@/lib/utils";

export default function PeoplePage() {
  const { ctx, can } = useAuth();
  const canViewSalary = can("hr.salary.view");
  const canManageSalary = can("hr.salary.manage");

  const [data, setData] = useState<{
    employees: StaffMember[];
    attendance: (AttendanceRow & { employees: { full_name: string } | null })[];
    leaves: LeaveRow[];
    salaries: { id: string; effective_from: string; net_monthly_salary: number; employees: { full_name: string; employee_code: string } | null }[];
  } | null>(null);

  const load = useCallback(async () => {
    if (!ctx) return;
    const supabase = getSupabase();
    const orgId = ctx.organizationId;
    const [empRes, attRes, leaveRes, salRes] = await Promise.all([
      supabase.from("employees").select("id, employee_code, full_name, designation, is_driver, status").eq("organization_id", orgId).order("full_name"),
      supabase.from("attendance_records").select("id, employee_id, attendance_date, status").eq("organization_id", orgId).order("attendance_date", { ascending: false }).limit(100),
      supabase.from("leave_requests").select("id, employee_id, leave_type, start_date, end_date, reason, status").eq("organization_id", orgId).order("created_at", { ascending: false }).limit(50),
      canViewSalary
        ? supabase.from("salary_records").select("id, employee_id, effective_from, net_monthly_salary").eq("organization_id", orgId).order("effective_from", { ascending: false }).limit(50)
        : Promise.resolve({ data: [] as { id: string; employee_id: string; effective_from: string; net_monthly_salary: number }[] }),
    ]);
    const empMap = new Map((empRes.data ?? []).map((e) => [e.id, e]));
    setData({
      employees: empRes.data ?? [],
      attendance: (attRes.data ?? []).map((a) => {
        const e = empMap.get(a.employee_id);
        return { ...a, employees: e ? { full_name: e.full_name } : null };
      }) as never,
      leaves: (leaveRes.data ?? []).map((l) => {
        const e = empMap.get(l.employee_id);
        return { ...l, employees: e ? { full_name: e.full_name } : null };
      }) as never,
      salaries: (salRes.data ?? []).map((s) => {
        const e = empMap.get(s.employee_id);
        return { ...s, employees: e ? { full_name: e.full_name, employee_code: e.employee_code } : null };
      }) as never,
    });
  }, [ctx, canViewSalary]);

  useEffect(() => {
    void load();
  }, [load]);

  const driverCount = (data?.employees ?? []).filter((e) => e.is_driver).length;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-lg font-semibold text-ink md:text-2xl">People &amp; HR</h1>
        <p className="text-xs text-muted md:text-sm">
          Employees, drivers, attendance, leave, and salary records
        </p>
      </div>

      {!data ? (
        <div className="h-64 animate-pulse rounded-md border border-border bg-surface" />
      ) : (
        <>
          <PeopleActions
            employees={data.employees}
            canManageSalary={canManageSalary}
            onChanged={() => void load()}
          />

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 md:gap-4">
            <StatMetric label="Total Staff" value={data.employees.length} />
            <StatMetric label="Active Drivers" value={driverCount} />
            <StatMetric label="Attendance Logs" value={data.attendance.length} />
            <StatMetric label="Leave Requests" value={data.leaves.length} />
          </div>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <AttendanceRollCall
              employees={data.employees}
              attendance={data.attendance}
              onChanged={() => void load()}
            />
            <LeaveRequestsBoard
              employees={data.employees}
              leaves={data.leaves}
              onChanged={() => void load()}
            />
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Panel>
              <PanelHeader title="Employees & Drivers" />
              <div className="divide-y divide-border">
                {data.employees.length === 0 ? (
                  <div className="p-6 text-center text-xs text-muted">No employees added yet.</div>
                ) : (
                  data.employees.map((emp) => (
                    <div key={emp.id} className="flex items-center justify-between px-4 py-2.5 text-xs md:px-5 md:py-3 md:text-sm">
                      <div>
                        <div className="font-medium text-ink">
                          {emp.full_name} <span className="font-mono text-muted">({emp.employee_code})</span>
                        </div>
                        <div className="text-muted">
                          {emp.designation} {emp.is_driver ? "· Driver" : ""}
                        </div>
                      </div>
                      {emp.status !== "active" && (
                        <Badge tone={statusTone(emp.status)}>{emp.status}</Badge>
                      )}
                    </div>
                  ))
                )}
              </div>
            </Panel>

            <Panel>
              <PanelHeader title="Attendance Log" description="Daily attendance records" />
              <div className="divide-y divide-border">
                {data.attendance.length === 0 ? (
                  <div className="p-6 text-center text-xs text-muted">No attendance entries yet.</div>
                ) : (
                  data.attendance.slice(0, 12).map((a) => (
                    <div key={a.id} className="flex items-center justify-between px-4 py-2.5 text-xs md:px-5 md:py-3 md:text-sm">
                      <div>
                        <div className="font-medium text-ink">{a.employees?.full_name ?? "Employee"}</div>
                        <div className="text-muted">{formatDate(a.attendance_date)}</div>
                      </div>
                      <Badge tone={statusTone(a.status)}>{a.status}</Badge>
                    </div>
                  ))
                )}
              </div>
            </Panel>

            {canViewSalary ? (
              <Panel className="lg:col-span-2">
                <PanelHeader title="Salary Records" description="Authorized HR and payroll records" />
                <div className="divide-y divide-border">
                  {data.salaries.length === 0 ? (
                    <div className="p-6 text-center text-xs text-muted">No salary records configured.</div>
                  ) : (
                    data.salaries.map((s) => (
                      <div key={s.id} className="flex items-center justify-between px-4 py-2.5 text-xs md:px-5 md:py-3 md:text-sm">
                        <div>
                          <div className="font-medium text-ink">
                            {s.employees?.full_name ?? "Employee"} ({s.employees?.employee_code})
                          </div>
                          <div className="text-muted">Effective {formatDate(s.effective_from)}</div>
                        </div>
                        <span className="font-semibold tabular-nums text-ink">
                          {formatCurrency(s.net_monthly_salary, ctx?.currencyCode)} / mo
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </Panel>
            ) : (
              <Panel className="lg:col-span-2">
                <PanelHeader
                  title="Salary & Payroll Information"
                  description="Access restricted by organization permissions (hr.salary.view required)"
                />
                <div className="p-4 text-xs text-muted">
                  Your role ({ctx?.roleName}) does not have permission to view employee salary records.
                </div>
              </Panel>
            )}
          </div>
        </>
      )}
    </div>
  );
}
