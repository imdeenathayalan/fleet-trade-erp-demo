import { useState } from "react";
import { Panel, PanelHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/context/auth-context";
import { getSupabase } from "@/lib/supabase/browser";

interface MemberRow {
  id: string;
  user_id: string;
  role_id: string;
  status: "invited" | "active" | "suspended";
}

export function UsersManager({
  members,
  roles,
  employees,
  onChanged,
}: {
  members: MemberRow[];
  roles: { id: string; slug: string; name: string }[];
  employees: { id: string; full_name: string; employee_code: string; user_id: string | null; is_driver: boolean }[];
  onChanged?: () => void;
}) {
  const { ctx } = useAuth();
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRoleId, setInviteRoleId] = useState(roles[0]?.id ?? "");
  const [inviteEmployeeId, setInviteEmployeeId] = useState("");
  const [inviting, setInviting] = useState(false);

  async function handleInvite(e: React.FormEvent) {
    e.preventDefault();
    if (!ctx || !inviteEmail.trim() || !inviteRoleId) return;
    setInviting(true);
    setError(null);
    setMessage(null);
    const { data, error: rpcErr } = await getSupabase().rpc("invite_org_staff" as never, {
      p_org_id: ctx.organizationId,
      p_email: inviteEmail.trim(),
      p_role_id: inviteRoleId,
      p_branch_id: ctx.branchId,
      p_employee_id: inviteEmployeeId || null,
    } as never);
    setInviting(false);
    if (rpcErr) {
      setError(rpcErr.message);
      return;
    }
    const res = data as { email?: string; status?: string } | null;
    setMessage(
      res?.status === "active"
        ? `Added ${res.email ?? inviteEmail} to your company.`
        : `Invitation queued for ${res?.email ?? inviteEmail}. They will join automatically once they verify and sign in.`,
    );
    setInviteEmail("");
    setInviteEmployeeId("");
    onChanged?.();
  }

  async function updateMember(memberId: string, roleId: string, status: "active" | "suspended") {
    if (!ctx) return;
    setError(null);
    setMessage(null);
    const supabase = getSupabase();
    const { error: updErr } = await supabase
      .from("organization_members")
      .update({ role_id: roleId, status, updated_at: new Date().toISOString() })
      .eq("id", memberId)
      .eq("organization_id", ctx.organizationId);
    if (updErr) {
      setError(updErr.message);
      return;
    }
    setMessage("Member updated.");
    onChanged?.();
  }

  async function linkEmployee(employeeId: string, userId: string | null) {
    if (!ctx) return;
    setError(null);
    setMessage(null);
    const supabase = getSupabase();
    const { error: updErr } = await supabase
      .from("employees")
      .update({ user_id: userId, updated_at: new Date().toISOString() })
      .eq("id", employeeId)
      .eq("organization_id", ctx.organizationId);
    if (updErr) {
      setError(updErr.message);
      return;
    }
    setMessage("Employee login link updated.");
    onChanged?.();
  }

  return (
    <div className="space-y-4">
      {error && (
        <div className="rounded border border-danger-border bg-danger-bg px-3 py-2 text-xs text-danger-text">
          {error}
        </div>
      )}
      {message && (
        <div className="rounded border border-success-border bg-success-bg px-3 py-2 text-xs text-success-text">
          {message}
        </div>
      )}

      <Panel>
        <PanelHeader
          title="Invite Staff / Driver"
          description="Invite a team member by email and assign their role (7-day expiry)"
        />
        <form onSubmit={handleInvite} className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-4 sm:items-end">
          <div>
            <label htmlFor="inv-email" className="mb-1 block text-xs font-medium text-ink">
              Email Address *
            </label>
            <input
              id="inv-email"
              type="email"
              required
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              placeholder="staff@company.com"
              className="h-10 w-full rounded border border-border px-2.5 text-sm"
            />
          </div>
          <div>
            <label htmlFor="inv-role" className="mb-1 block text-xs font-medium text-ink">
              Role *
            </label>
            <select
              id="inv-role"
              required
              value={inviteRoleId}
              onChange={(e) => setInviteRoleId(e.target.value)}
              className="h-10 w-full rounded border border-border bg-surface px-2.5 text-sm"
            >
              {roles.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="inv-emp" className="mb-1 block text-xs font-medium text-ink">
              Link Driver / Employee (Optional)
            </label>
            <select
              id="inv-emp"
              value={inviteEmployeeId}
              onChange={(e) => setInviteEmployeeId(e.target.value)}
              className="h-10 w-full rounded border border-border bg-surface px-2.5 text-sm"
            >
              <option value="">None</option>
              {employees
                .filter((emp) => !emp.user_id)
                .map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.full_name} ({emp.is_driver ? "Driver" : "Staff"})
                  </option>
                ))}
            </select>
          </div>
          <Button type="submit" className="h-10" disabled={inviting}>
            {inviting ? "Inviting..." : "Send Invite"}
          </Button>
        </form>
      </Panel>

      <Panel>
        <PanelHeader title="Organization Members & Roles" />
        <div className="divide-y divide-border">
          {members.map((m) => (
            <div key={m.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs">
              <div>
                <div className="font-mono font-semibold text-ink">{m.user_id}</div>
                <div className="text-muted">Member</div>
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={m.role_id}
                  onChange={(e) =>
                    void updateMember(
                      m.id,
                      e.target.value,
                      m.status === "suspended" ? "suspended" : "active",
                    )
                  }
                  className="h-9 rounded border border-border bg-surface px-2 text-xs"
                >
                  {roles.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
                {m.status !== "active" && (
                  <Badge tone="danger">{m.status}</Badge>
                )}
                <button
                  type="button"
                  onClick={() =>
                    void updateMember(
                      m.id,
                      m.role_id,
                      m.status === "active" ? "suspended" : "active",
                    )
                  }
                  className="text-xs font-medium text-blue-700 hover:underline"
                >
                  {m.status === "active" ? "Suspend" : "Activate"}
                </button>
              </div>
            </div>
          ))}
        </div>
      </Panel>

      <Panel>
        <PanelHeader
          title="Link Login Accounts to Employee / Driver Records"
          description="Required for drivers to view their assigned trips in the Driver Portal"
        />
        <div className="divide-y divide-border">
          {employees.map((emp) => (
            <div key={emp.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs">
              <div>
                <div className="font-semibold text-ink">
                  {emp.full_name} {emp.is_driver ? "(Driver)" : ""}
                </div>
                <div className="text-muted">{emp.is_driver ? "Driver" : "Staff"}</div>
              </div>
              <select
                value={emp.user_id ?? ""}
                onChange={(e) => void linkEmployee(emp.id, e.target.value || null)}
                className="h-9 rounded border border-border bg-surface px-2 text-xs"
              >
                <option value="">Not linked</option>
                {members.map((m) => (
                  <option key={m.user_id} value={m.user_id}>
                    {m.user_id}
                  </option>
                ))}
              </select>
            </div>
          ))}
        </div>
      </Panel>
    </div>
  );
}
