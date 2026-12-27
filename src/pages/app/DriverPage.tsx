import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "@/context/auth-context";
import { getSupabase } from "@/lib/supabase/browser";
import { getTodayKolkataDate } from "@/lib/dal/context";
import { Panel, PanelHeader } from "@/components/ui/card";
import { Badge, statusTone } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DriverTripActions } from "@/components/driver/driver-actions";
import { formatDate } from "@/lib/utils";

interface AttendanceRow {
  id: string;
  attendance_date: string;
  status: string;
  check_in_at: string | null;
}

interface LeaveRow {
  id: string;
  leave_type: string;
  start_date: string;
  end_date: string;
  status: string;
}

export default function DriverPage() {
  const { ctx } = useAuth();
  const [employee, setEmployee] = useState<{
    id: string;
    full_name: string;
    employee_code: string;
  } | null>(null);
  const [attendance, setAttendance] = useState<AttendanceRow[]>([]);
  const [leaves, setLeaves] = useState<LeaveRow[]>([]);
  const [myTrips, setMyTrips] = useState<
    {
      id: string;
      trip_number: string;
      trip_date: string;
      quantity: number;
      origin_location: string | null;
      destination_location: string | null;
      operational_status: string;
    }[]
  >([]);
  const [myExpenses, setMyExpenses] = useState<
    { id: string; bill_number: string; category: string; expense_date: string; approval_status: string }[]
  >([]);

  const [leaveOpen, setLeaveOpen] = useState(false);
  const [leaveType, setLeaveType] = useState("casual");
  const [leaveStart, setLeaveStart] = useState(getTodayKolkataDate());
  const [leaveEnd, setLeaveEnd] = useState(getTodayKolkataDate());
  const [leaveReason, setLeaveReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [hrmsMsg, setHrmsMsg] = useState<string | null>(null);
  const [hrmsErr, setHrmsErr] = useState<string | null>(null);

  const today = getTodayKolkataDate();

  const load = useCallback(async () => {
    if (!ctx) return;
    const supabase = getSupabase();
    const { data: emp } = await supabase
      .from("employees")
      .select("id, full_name, employee_code")
      .eq("organization_id", ctx.organizationId)
      .eq("user_id", ctx.userId)
      .maybeSingle();

    setEmployee(emp);

    const [tripsRes, expRes, attRes, leaveRes] = await Promise.all([
      emp
        ? supabase
            .from("trips")
            .select(
              "id, trip_number, trip_date, quantity, origin_location, destination_location, operational_status",
            )
            .eq("organization_id", ctx.organizationId)
            .eq("driver_id", emp.id)
            .order("trip_date", { ascending: false })
            .limit(20)
        : Promise.resolve({ data: [] }),
      supabase
        .from("expense_bills")
        .select("id, bill_number, category, expense_date, approval_status")
        .eq("organization_id", ctx.organizationId)
        .eq("submitted_by", ctx.userId)
        .order("expense_date", { ascending: false })
        .limit(20),
      emp
        ? supabase
            .from("attendance_records")
            .select("id, attendance_date, status, check_in_at")
            .eq("organization_id", ctx.organizationId)
            .eq("employee_id", emp.id)
            .order("attendance_date", { ascending: false })
            .limit(7)
        : Promise.resolve({ data: [] }),
      emp
        ? supabase
            .from("leave_requests")
            .select("id, leave_type, start_date, end_date, status")
            .eq("organization_id", ctx.organizationId)
            .eq("employee_id", emp.id)
            .order("created_at", { ascending: false })
            .limit(10)
        : Promise.resolve({ data: [] }),
    ]);

    setMyTrips(tripsRes.data ?? []);
    setMyExpenses(expRes.data ?? []);
    setAttendance((attRes.data ?? []) as AttendanceRow[]);
    setLeaves((leaveRes.data ?? []) as LeaveRow[]);
  }, [ctx]);

  useEffect(() => {
    void load();
  }, [load]);

  const todayAttendance = attendance.find((a) => a.attendance_date === today);

  async function handleCheckIn() {
    if (!ctx || !employee) return;
    setBusy(true);
    setHrmsErr(null);
    setHrmsMsg(null);
    const { error } = await getSupabase().from("attendance_records").insert({
      organization_id: ctx.organizationId,
      employee_id: employee.id,
      attendance_date: today,
      status: "present",
      check_in_at: new Date().toISOString(),
    });
    setBusy(false);
    if (error) {
      setHrmsErr(error.message);
      return;
    }
    setHrmsMsg("Checked in for today.");
    void load();
  }

  async function handleRequestLeave(e: React.FormEvent) {
    e.preventDefault();
    if (!ctx || !employee) return;
    setBusy(true);
    setHrmsErr(null);
    setHrmsMsg(null);
    const { error } = await getSupabase().from("leave_requests").insert({
      organization_id: ctx.organizationId,
      employee_id: employee.id,
      leave_type: leaveType,
      start_date: leaveStart,
      end_date: leaveEnd,
      reason: leaveReason.trim() || null,
    });
    setBusy(false);
    if (error) {
      setHrmsErr(error.message);
      return;
    }
    setLeaveReason("");
    setLeaveOpen(false);
    setHrmsMsg("Leave request submitted.");
    void load();
  }

  return (
    <div className="mx-auto max-w-md space-y-4">
      <div>
        <h1 className="text-lg font-semibold text-ink">Driver Workspace</h1>
        <p className="text-xs text-muted">
          {employee ? `${employee.full_name} (${employee.employee_code})` : ctx?.fullName}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        <a
          href="#attendance"
          className="flex min-h-[44px] items-center justify-center rounded-md border border-border bg-surface p-3 text-center text-xs font-semibold text-ink hover:border-blue-700"
        >
          1. Attendance
        </a>
        <a
          href="#my-trips"
          className="flex min-h-[44px] items-center justify-center rounded-md border border-border bg-surface p-3 text-center text-xs font-semibold text-ink hover:border-blue-700"
        >
          2. My Trips
        </a>
        <Link
          to="/accounts/expenses"
          className="flex min-h-[44px] items-center justify-center rounded-md border border-border bg-blue-700 p-3 text-center text-xs font-semibold text-white hover:bg-[#0B3258]"
        >
          3. Submit Expense
        </Link>
        <a
          href="#my-records"
          className="flex min-h-[44px] items-center justify-center rounded-md border border-border bg-surface p-3 text-center text-xs font-semibold text-ink hover:border-blue-700"
        >
          4. My Records
        </a>
      </div>

      {/* Driver HRMS: Attendance & Leave */}
      <div id="attendance">
        <Panel>
          <PanelHeader
            title="Attendance &amp; Leave (HRMS)"
            description={`Today: ${formatDate(today)}`}
            action={
              employee && (
                <button
                  type="button"
                  onClick={() => setLeaveOpen((v) => !v)}
                  className="text-xs font-medium text-blue-700 hover:underline"
                >
                  {leaveOpen ? "Close Leave" : "Request Leave"}
                </button>
              )
            }
          />
          {!employee ? (
            <p className="text-xs text-muted">
              Your login is not linked to a driver employee profile yet. Ask your Admin/HR to link it in{" "}
              <span className="font-medium text-ink">Settings → Users &amp; Driver Links</span>.
            </p>
          ) : (
            <div className="space-y-3">
              {hrmsErr && (
                <div className="rounded border border-danger-border bg-danger-bg px-3 py-2 text-xs text-danger-text">
                  {hrmsErr}
                </div>
              )}
              {hrmsMsg && (
                <div className="rounded border border-success-border bg-success-bg px-3 py-2 text-xs text-success-text">
                  {hrmsMsg}
                </div>
              )}

              <div className="flex items-center justify-between gap-2 rounded-md border border-border bg-canvas/50 p-3">
                <div className="text-xs">
                  <div className="font-semibold text-ink">Today&apos;s Status</div>
                  <div className="text-muted">
                    {todayAttendance
                      ? `Marked ${todayAttendance.status.toUpperCase()}`
                      : "Not checked in yet"}
                  </div>
                </div>
                {todayAttendance ? (
                  <Badge tone={statusTone(todayAttendance.status)}>{todayAttendance.status}</Badge>
                ) : (
                  <Button size="sm" disabled={busy} onClick={() => void handleCheckIn()}>
                    {busy ? "Saving..." : "Check In Present"}
                  </Button>
                )}
              </div>

              {leaveOpen && (
                <form
                  onSubmit={handleRequestLeave}
                  className="space-y-2.5 rounded-md border border-border bg-canvas p-3"
                >
                  <div>
                    <label htmlFor="drv-leave-type" className="mb-1 block text-xs font-medium text-ink">
                      Leave Type
                    </label>
                    <select
                      id="drv-leave-type"
                      value={leaveType}
                      onChange={(e) => setLeaveType(e.target.value)}
                      className="h-10 w-full rounded border border-border bg-white px-2.5 text-sm"
                    >
                      <option value="casual">Casual Leave</option>
                      <option value="sick">Sick Leave</option>
                      <option value="earned">Earned Leave</option>
                    </select>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label htmlFor="drv-leave-start" className="mb-1 block text-xs font-medium text-ink">
                        From Date
                      </label>
                      <input
                        id="drv-leave-start"
                        type="date"
                        required
                        value={leaveStart}
                        onChange={(e) => setLeaveStart(e.target.value)}
                        className="h-10 w-full rounded border border-border bg-white px-2 text-xs"
                      />
                    </div>
                    <div>
                      <label htmlFor="drv-leave-end" className="mb-1 block text-xs font-medium text-ink">
                        To Date
                      </label>
                      <input
                        id="drv-leave-end"
                        type="date"
                        required
                        value={leaveEnd}
                        onChange={(e) => setLeaveEnd(e.target.value)}
                        className="h-10 w-full rounded border border-border bg-white px-2 text-xs"
                      />
                    </div>
                  </div>
                  <div>
                    <label htmlFor="drv-leave-reason" className="mb-1 block text-xs font-medium text-ink">
                      Reason
                    </label>
                    <input
                      id="drv-leave-reason"
                      type="text"
                      value={leaveReason}
                      onChange={(e) => setLeaveReason(e.target.value)}
                      placeholder="Optional note"
                      className="h-10 w-full rounded border border-border bg-white px-2.5 text-sm"
                    />
                  </div>
                  <Button type="submit" size="sm" className="w-full" disabled={busy}>
                    {busy ? "Submitting..." : "Submit Leave Request"}
                  </Button>
                </form>
              )}

              {leaves.length > 0 && (
                <div className="divide-y divide-border rounded-md border border-border">
                  {leaves.slice(0, 4).map((l) => (
                    <div key={l.id} className="flex items-center justify-between px-3 py-2 text-xs">
                      <div>
                        <span className="font-medium capitalize text-ink">{l.leave_type}</span>
                        <span className="ml-2 text-muted">
                          {formatDate(l.start_date)} → {formatDate(l.end_date)}
                        </span>
                      </div>
                      <Badge tone={statusTone(l.status)}>{l.status}</Badge>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </Panel>
      </div>

      <Panel>
        <PanelHeader title="My Assigned Trips" />
        <div id="my-trips" className="divide-y divide-border">
          {myTrips.length === 0 ? (
            <div className="p-4 text-xs text-muted">No trips assigned yet.</div>
          ) : (
            myTrips.map((t) => (
              <div key={t.id} className="space-y-2 px-4 py-3 text-xs">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="font-mono font-semibold text-ink">{t.trip_number}</div>
                    <div className="text-muted">
                      {t.origin_location ?? "Origin"} → {t.destination_location ?? "Destination"} ·{" "}
                      {formatDate(t.trip_date)}
                    </div>
                  </div>
                  <Badge tone={statusTone(t.operational_status)}>{t.operational_status}</Badge>
                </div>
                <DriverTripActions
                  tripId={t.id}
                  organizationId={ctx?.organizationId ?? ""}
                  operationalStatus={t.operational_status}
                  orderedQty={Number(t.quantity ?? 1)}
                  onChanged={() => void load()}
                />
              </div>
            ))
          )}
        </div>
      </Panel>

      <Panel>
        <PanelHeader title="My Submitted Expenses" />
        <div id="my-records" className="divide-y divide-border">
          {myExpenses.length === 0 ? (
            <div className="p-4 text-xs text-muted">No expenses submitted yet.</div>
          ) : (
            myExpenses.map((e) => (
              <div key={e.id} className="flex items-center justify-between px-4 py-3 text-xs">
                <div>
                  <div className="font-mono font-semibold text-ink">
                    {e.bill_number} · {e.category}
                  </div>
                  <div className="text-muted">{formatDate(e.expense_date)}</div>
                </div>
                <Badge tone={statusTone(e.approval_status)}>{e.approval_status}</Badge>
              </div>
            ))
          )}
        </div>
      </Panel>
    </div>
  );
}
