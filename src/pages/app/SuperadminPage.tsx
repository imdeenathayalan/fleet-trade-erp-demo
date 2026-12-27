import { useCallback, useEffect, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { useAuth } from "@/context/auth-context";
import { getSupabase } from "@/lib/supabase/browser";
import { Panel, PanelHeader, StatMetric } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ShieldIcon, CloseIcon } from "@/components/icons/inaivo-icons";
import { formatDate } from "@/lib/utils";

interface PlatformCompany {
  organization_id: string;
  name: string;
  legal_name: string | null;
  gstin: string | null;
  plan_name: string;
  status: "active" | "trial" | "suspended" | "archived";
  max_users: number;
  max_vehicles: number;
  max_monthly_trips: number;
  users_count: number;
  vehicles_count: number;
  monthly_trips_count: number;
  invoices_count: number;
  owner_email: string | null;
  created_at: string;
}

interface PlatformUser {
  user_id: string;
  email: string;
  full_name: string;
  organization_id: string | null;
  organization_name: string | null;
  role_name: string | null;
  member_status: string | null;
  created_at: string;
}

interface PlatformAuditRow {
  id: string;
  action: string;
  target_organization_id: string | null;
  details: Record<string, unknown>;
  created_at: string;
}

const ACCESS_LABEL: Record<string, string> = {
  active: "Enabled",
  trial: "Trial",
  suspended: "Suspended",
  archived: "Archived",
};

export default function SuperadminPage() {
  const { isPlatformAdmin, platformAdminStatus, loading: authLoading } = useAuth();
  const [companies, setCompanies] = useState<PlatformCompany[]>([]);
  const [users, setUsers] = useState<PlatformUser[]>([]);
  const [auditLogs, setAuditLogs] = useState<PlatformAuditRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [tab, setTab] = useState<"companies" | "users" | "audit">("companies");

  // Create Company & Owner modal
  const [createOpen, setCreateOpen] = useState(false);
  const [compName, setCompName] = useState("");
  const [legalName, setLegalName] = useState("");
  const [gstin, setGstin] = useState("");
  const [ownerEmail, setOwnerEmail] = useState("");
  const [planName, setPlanName] = useState("standard");
  const [maxUsers, setMaxUsers] = useState("15");
  const [maxVehicles, setMaxVehicles] = useState("25");
  const [maxTrips, setMaxTrips] = useState("1000");
  const [saving, setSaving] = useState(false);

  // Edit Company modal
  const [editingOrg, setEditingOrg] = useState<PlatformCompany | null>(null);
  const [editName, setEditName] = useState("");
  const [editLegal, setEditLegal] = useState("");
  const [editGstin, setEditGstin] = useState("");
  const [editStatus, setEditStatus] = useState<"active" | "trial" | "suspended" | "archived">("active");
  const [editPlan, setEditPlan] = useState("standard");
  const [editUsers, setEditUsers] = useState("15");
  const [editVehicles, setEditVehicles] = useState("25");
  const [editTrips, setEditTrips] = useState("1000");

  // Archive Company modal (replaces permanent delete for GST/audit retention)
  const [archiveTarget, setArchiveTarget] = useState<PlatformCompany | null>(null);
  const [archiveConfirmText, setArchiveConfirmText] = useState("");
  const [archiveReason, setArchiveReason] = useState("");

  const load = useCallback(async () => {
    if (!isPlatformAdmin) return;
    setLoading(true);
    setError(null);
    const supabase = getSupabase();
    const [compRes, userRes, auditRes] = await Promise.all([
      supabase.rpc("superadmin_list_companies" as never),
      supabase.rpc("superadmin_list_all_users" as never),
      supabase
        .from("platform_audit_logs" as "audit_logs")
        .select("id, action, target_organization_id, details, created_at")
        .order("created_at", { ascending: false })
        .limit(50),
    ]);

    if (compRes.error) {
      setError(compRes.error.message);
    } else {
      setCompanies((compRes.data ?? []) as PlatformCompany[]);
    }

    if (userRes.error) {
      setError((prev) => prev ?? userRes.error!.message);
    } else {
      setUsers((userRes.data ?? []) as PlatformUser[]);
    }

    if (!auditRes.error) {
      setAuditLogs((auditRes.data ?? []) as unknown as PlatformAuditRow[]);
    }
    setLoading(false);
  }, [isPlatformAdmin]);

  useEffect(() => {
    if (!authLoading && isPlatformAdmin) {
      void load();
    }
  }, [authLoading, isPlatformAdmin, load]);

  if (!authLoading && platformAdminStatus === "none") {
    return <Navigate to="/dashboard" replace />;
  }

  if (!authLoading && platformAdminStatus === "mfa_required") {
    return (
      <div className="mx-auto max-w-md py-10">
        <Panel className="p-6 text-center">
          <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded border border-border bg-[#071730] text-white">
            <ShieldIcon className="h-5 w-5" />
          </div>
          <h1 className="text-base font-semibold text-ink">Two-Step Verification Required</h1>
          <p className="mt-2 text-xs leading-relaxed text-muted">
            Platform Administration requires Authenticator App verification (AAL2). Enroll or sign in with your authenticator code, then refresh.
          </p>
          <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:justify-center">
            <Link
              to="/settings/security"
              className="inline-flex min-h-[44px] items-center justify-center rounded-md bg-blue-700 px-4 text-xs font-medium text-white hover:bg-[#0B3258]"
            >
              Open Security &amp; Two-Step Login
            </Link>
          </div>
        </Panel>
      </div>
    );
  }

  async function handleCreateCompany(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setMessage(null);
    const { data, error: rpcErr } = await getSupabase().rpc("superadmin_create_company" as never, {
      p_name: compName.trim(),
      p_legal_name: legalName.trim() || null,
      p_gstin: gstin.trim() || null,
      p_branch_name: "Head Office",
      p_branch_code: "HO",
      p_owner_email: ownerEmail.trim(),
      p_plan_name: planName,
      p_max_users: Number(maxUsers) || 15,
      p_max_vehicles: Number(maxVehicles) || 25,
      p_max_monthly_trips: Number(maxTrips) || 1000,
    } as never);

    setSaving(false);
    if (rpcErr) {
      setError(rpcErr.message);
      return;
    }

    const res = data as { owner_email?: string; owner_status?: string } | null;
    setMessage(
      `Company "${compName.trim()}" created. Owner ${res?.owner_email ?? ownerEmail}: ${
        res?.owner_status === "active"
          ? "ready now"
          : "will activate automatically when they verify and sign in with this email"
      }.`,
    );
    setCompName("");
    setLegalName("");
    setGstin("");
    setOwnerEmail("");
    setCreateOpen(false);
    void load();
  }

  function startEdit(c: PlatformCompany) {
    setArchiveTarget(null);
    setEditingOrg(c);
    setEditName(c.name);
    setEditLegal(c.legal_name ?? "");
    setEditGstin(c.gstin ?? "");
    setEditStatus(c.status);
    setEditPlan(c.plan_name);
    setEditUsers(String(c.max_users));
    setEditVehicles(String(c.max_vehicles));
    setEditTrips(String(c.max_monthly_trips));
  }

  async function handleSaveCompany(e: React.FormEvent) {
    e.preventDefault();
    if (!editingOrg) return;
    setSaving(true);
    setError(null);
    setMessage(null);
    const { error: rpcErr } = await getSupabase().rpc("superadmin_update_company" as never, {
      p_org_id: editingOrg.organization_id,
      p_name: editName.trim(),
      p_legal_name: editLegal.trim() || null,
      p_gstin: editGstin.trim() || null,
      p_status: editStatus,
      p_plan_name: editPlan,
      p_max_users: Number(editUsers) || 15,
      p_max_vehicles: Number(editVehicles) || 25,
      p_max_monthly_trips: Number(editTrips) || 1000,
    } as never);

    setSaving(false);
    if (rpcErr) {
      setError(rpcErr.message);
      return;
    }
    setMessage(`Updated "${editName.trim()}".`);
    setEditingOrg(null);
    void load();
  }

  async function handleArchiveCompany(e: React.FormEvent) {
    e.preventDefault();
    if (!archiveTarget) return;
    if (archiveConfirmText.trim() !== archiveTarget.name) {
      setError(`Type "${archiveTarget.name}" exactly to confirm archiving.`);
      return;
    }
    setSaving(true);
    setError(null);
    setMessage(null);
    const { error: rpcErr } = await getSupabase().rpc("superadmin_archive_company" as never, {
      p_org_id: archiveTarget.organization_id,
      p_reason: archiveReason.trim() || "Archived by platform administrator",
    } as never);
    setSaving(false);
    if (rpcErr) {
      setError(rpcErr.message);
      return;
    }
    setMessage(
      `Archived "${archiveTarget.name}". All user access is blocked while preserving GST & audit records.`,
    );
    setArchiveTarget(null);
    setArchiveConfirmText("");
    setArchiveReason("");
    void load();
  }

  async function updateMemberAccess(
    orgId: string,
    userId: string,
    status: "active" | "suspended" | "removed",
  ) {
    setError(null);
    setMessage(null);
    const { error: rpcErr } = await getSupabase().rpc("superadmin_set_member_status" as never, {
      p_org_id: orgId,
      p_user_id: userId,
      p_status: status,
    } as never);
    if (rpcErr) {
      setError(rpcErr.message);
      return;
    }
    setMessage(`User access updated (${status}).`);
    void load();
  }

  const q = search.trim().toLowerCase();
  const filteredCompanies = companies.filter(
    (c) =>
      !q ||
      c.name.toLowerCase().includes(q) ||
      (c.owner_email ?? "").toLowerCase().includes(q) ||
      (c.gstin ?? "").toLowerCase().includes(q),
  );
  const filteredUsers = users.filter(
    (u) =>
      !q ||
      u.email.toLowerCase().includes(q) ||
      u.full_name.toLowerCase().includes(q) ||
      (u.organization_name ?? "").toLowerCase().includes(q),
  );

  const enabledCount = companies.filter((c) => c.status === "active").length;
  const totalMonthlyTrips = companies.reduce((s, c) => s + Number(c.monthly_trips_count ?? 0), 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 border-b border-border pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded border border-border bg-[#071730] text-white">
            <ShieldIcon className="h-4 w-4" />
          </div>
          <div>
            <h1 className="text-lg font-semibold text-ink">Platform Administration</h1>
            <p className="text-xs text-muted">
              Company provisioning, isolated owner accounts, usage limits, and audit log
            </p>
          </div>
        </div>
        <Button onClick={() => setCreateOpen(true)}>+ New Company &amp; Owner</Button>
      </div>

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

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatMetric label="Total Companies" value={companies.length} />
        <StatMetric label="Enabled Companies" value={enabledCount} />
        <StatMetric label="Total Users" value={users.length} />
        <StatMetric label="Monthly Trips" value={totalMonthlyTrips} />
      </div>

      {/* Create Company & Isolated Owner Modal Overlay */}
      {createOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#03132F]/55 p-0 sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="sa-create-title"
        >
          <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-t-lg border border-border bg-surface shadow-xl sm:rounded-lg">
            <div className="sticky top-0 z-10 flex items-center justify-between border-b border-border bg-surface px-4 py-3 sm:px-5">
              <div>
                <h2 id="sa-create-title" className="text-base font-semibold text-ink">
                  Create Company &amp; Owner Account
                </h2>
                <p className="text-xs text-muted">
                  Only the assigned owner can access and manage this company
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                aria-label="Close modal"
                className="inline-flex h-9 w-9 items-center justify-center rounded text-muted hover:bg-canvas hover:text-ink"
              >
                <CloseIcon className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleCreateCompany} className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 sm:p-5">
              <div>
                <label htmlFor="sa-comp" className="mb-1 block text-xs font-medium text-ink">
                  Company Name *
                </label>
                <input
                  id="sa-comp"
                  required
                  value={compName}
                  onChange={(e) => setCompName(e.target.value)}
                  placeholder="e.g. Sri Murugan Traders"
                  className="h-10 w-full rounded border border-border px-2.5 text-sm"
                />
              </div>
              <div>
                <label htmlFor="sa-owner" className="mb-1 block text-xs font-medium text-ink">
                  Owner Email *
                </label>
                <input
                  id="sa-owner"
                  type="email"
                  required
                  value={ownerEmail}
                  onChange={(e) => setOwnerEmail(e.target.value)}
                  placeholder="owner@company.com"
                  className="h-10 w-full rounded border border-border px-2.5 text-sm"
                />
              </div>
              <div>
                <label htmlFor="sa-legal" className="mb-1 block text-xs font-medium text-ink">
                  Legal Name
                </label>
                <input
                  id="sa-legal"
                  value={legalName}
                  onChange={(e) => setLegalName(e.target.value)}
                  placeholder="Optional"
                  className="h-10 w-full rounded border border-border px-2.5 text-sm"
                />
              </div>
              <div>
                <label htmlFor="sa-gstin" className="mb-1 block text-xs font-medium text-ink">
                  GSTIN
                </label>
                <input
                  id="sa-gstin"
                  value={gstin}
                  onChange={(e) => setGstin(e.target.value)}
                  placeholder="Optional"
                  className="h-10 w-full rounded border border-border px-2.5 text-sm uppercase"
                />
              </div>
              <div>
                <label htmlFor="sa-plan" className="mb-1 block text-xs font-medium text-ink">
                  Tier
                </label>
                <input
                  id="sa-plan"
                  value={planName}
                  onChange={(e) => setPlanName(e.target.value)}
                  placeholder="e.g. basic, business"
                  className="h-10 w-full rounded border border-border px-2.5 text-sm"
                />
              </div>
              <div>
                <label htmlFor="sa-musers" className="mb-1 block text-xs font-medium text-ink">
                  Max Users
                </label>
                <input
                  id="sa-musers"
                  type="number"
                  min="1"
                  value={maxUsers}
                  onChange={(e) => setMaxUsers(e.target.value)}
                  className="h-10 w-full rounded border border-border px-2.5 text-sm"
                />
              </div>
              <div>
                <label htmlFor="sa-mveh" className="mb-1 block text-xs font-medium text-ink">
                  Max Vehicles
                </label>
                <input
                  id="sa-mveh"
                  type="number"
                  min="1"
                  value={maxVehicles}
                  onChange={(e) => setMaxVehicles(e.target.value)}
                  className="h-10 w-full rounded border border-border px-2.5 text-sm"
                />
              </div>
              <div>
                <label htmlFor="sa-mtrips" className="mb-1 block text-xs font-medium text-ink">
                  Max Monthly Trips
                </label>
                <input
                  id="sa-mtrips"
                  type="number"
                  min="1"
                  value={maxTrips}
                  onChange={(e) => setMaxTrips(e.target.value)}
                  className="h-10 w-full rounded border border-border px-2.5 text-sm"
                />
              </div>
              <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
                <Button type="button" variant="secondary" onClick={() => setCreateOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={saving}>
                  {saving ? "Creating..." : "Create Company"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Company Details & Limits Modal Overlay */}
      {editingOrg && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#03132F]/55 p-0 sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="sa-edit-title"
        >
          <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-t-lg border border-border bg-surface shadow-xl sm:rounded-lg">
            <div className="sticky top-0 z-10 flex items-center justify-between border-b border-border bg-surface px-4 py-3 sm:px-5">
              <div>
                <h2 id="sa-edit-title" className="text-base font-semibold text-ink">
                  Edit Company: {editingOrg.name}
                </h2>
                <p className="text-xs text-muted">
                  Owner: {editingOrg.owner_email ?? "Unassigned"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingOrg(null)}
                aria-label="Close modal"
                className="inline-flex h-9 w-9 items-center justify-center rounded text-muted hover:bg-canvas hover:text-ink"
              >
                <CloseIcon className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSaveCompany} className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 sm:p-5">
              <div>
                <label htmlFor="ed-name" className="mb-1 block text-xs font-medium text-ink">
                  Company Name *
                </label>
                <input
                  id="ed-name"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="h-10 w-full rounded border border-border px-2.5 text-sm"
                />
              </div>
              <div>
                <label htmlFor="ed-legal" className="mb-1 block text-xs font-medium text-ink">
                  Legal Name
                </label>
                <input
                  id="ed-legal"
                  value={editLegal}
                  onChange={(e) => setEditLegal(e.target.value)}
                  className="h-10 w-full rounded border border-border px-2.5 text-sm"
                />
              </div>
              <div>
                <label htmlFor="ed-gstin" className="mb-1 block text-xs font-medium text-ink">
                  GSTIN
                </label>
                <input
                  id="ed-gstin"
                  value={editGstin}
                  onChange={(e) => setEditGstin(e.target.value)}
                  className="h-10 w-full rounded border border-border px-2.5 text-sm uppercase"
                />
              </div>
              <div>
                <label htmlFor="ed-status" className="mb-1 block text-xs font-medium text-ink">
                  Access
                </label>
                <select
                  id="ed-status"
                  value={editStatus}
                  onChange={(e) =>
                    setEditStatus(e.target.value as "active" | "trial" | "suspended" | "archived")
                  }
                  className="h-10 w-full rounded border border-border bg-white px-2.5 text-sm"
                >
                  <option value="active">Enabled</option>
                  <option value="trial">Trial</option>
                  <option value="suspended">Suspended (Blocked)</option>
                  <option value="archived">Archived (Retained)</option>
                </select>
              </div>
              <div>
                <label htmlFor="ed-plan" className="mb-1 block text-xs font-medium text-ink">
                  Tier
                </label>
                <input
                  id="ed-plan"
                  value={editPlan}
                  onChange={(e) => setEditPlan(e.target.value)}
                  className="h-10 w-full rounded border border-border px-2.5 text-sm"
                />
              </div>
              <div>
                <label htmlFor="ed-u" className="mb-1 block text-xs font-medium text-ink">
                  Max Users
                </label>
                <input
                  id="ed-u"
                  type="number"
                  min="1"
                  value={editUsers}
                  onChange={(e) => setEditUsers(e.target.value)}
                  className="h-10 w-full rounded border border-border px-2.5 text-sm"
                />
              </div>
              <div>
                <label htmlFor="ed-v" className="mb-1 block text-xs font-medium text-ink">
                  Max Vehicles
                </label>
                <input
                  id="ed-v"
                  type="number"
                  min="1"
                  value={editVehicles}
                  onChange={(e) => setEditVehicles(e.target.value)}
                  className="h-10 w-full rounded border border-border px-2.5 text-sm"
                />
              </div>
              <div>
                <label htmlFor="ed-t" className="mb-1 block text-xs font-medium text-ink">
                  Max Monthly Trips
                </label>
                <input
                  id="ed-t"
                  type="number"
                  min="1"
                  value={editTrips}
                  onChange={(e) => setEditTrips(e.target.value)}
                  className="h-10 w-full rounded border border-border px-2.5 text-sm"
                />
              </div>
              <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
                <Button type="button" variant="secondary" onClick={() => setEditingOrg(null)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={saving}>
                  {saving ? "Saving..." : "Save Changes"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Archive Company Modal Overlay (GST 72-month retention compliant) */}
      {archiveTarget && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#03132F]/55 p-0 sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="sa-arch-title"
        >
          <div className="w-full max-w-md rounded-t-lg border border-danger-border bg-surface shadow-xl sm:rounded-lg">
            <div className="flex items-center justify-between border-b border-border px-4 py-3 sm:px-5">
              <div>
                <h2 id="sa-arch-title" className="text-base font-semibold text-ink">
                  Archive Company: {archiveTarget.name}
                </h2>
                <p className="text-xs text-muted">
                  Immediately blocks all user access while preserving GST invoices and audit logs.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setArchiveTarget(null);
                  setArchiveConfirmText("");
                  setArchiveReason("");
                }}
                aria-label="Close modal"
                className="inline-flex h-9 w-9 items-center justify-center rounded text-muted hover:bg-canvas hover:text-ink"
              >
                <CloseIcon className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleArchiveCompany} className="space-y-4 p-4 sm:p-5">
              <div>
                <label htmlFor="arch-reason" className="mb-1 block text-xs font-medium text-ink">
                  Reason
                </label>
                <input
                  id="arch-reason"
                  value={archiveReason}
                  onChange={(e) => setArchiveReason(e.target.value)}
                  placeholder="Optional archive reason"
                  className="h-10 w-full rounded border border-border px-2.5 text-sm"
                />
              </div>
              <div>
                <label htmlFor="arch-confirm" className="mb-1 block text-xs font-medium text-ink">
                  Type <strong>{archiveTarget.name}</strong> to confirm archive
                </label>
                <input
                  id="arch-confirm"
                  autoFocus
                  required
                  value={archiveConfirmText}
                  onChange={(e) => setArchiveConfirmText(e.target.value)}
                  placeholder={archiveTarget.name}
                  className="h-10 w-full rounded border border-danger-border px-2.5 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => {
                    setArchiveTarget(null);
                    setArchiveConfirmText("");
                    setArchiveReason("");
                  }}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={saving}
                  className="bg-[#8A2C23] text-white hover:bg-[#6e221b]"
                >
                  {saving ? "Archiving..." : "Archive Company"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Tabs + Search */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex rounded border border-border bg-surface p-0.5">
          <button
            type="button"
            onClick={() => setTab("companies")}
            className={`min-h-[36px] flex-1 rounded-sm px-3 text-xs font-medium sm:flex-none ${
              tab === "companies" ? "bg-navy-950 text-white" : "text-muted hover:text-ink"
            }`}
          >
            Companies ({companies.length})
          </button>
          <button
            type="button"
            onClick={() => setTab("users")}
            className={`min-h-[36px] flex-1 rounded-sm px-3 text-xs font-medium sm:flex-none ${
              tab === "users" ? "bg-navy-950 text-white" : "text-muted hover:text-ink"
            }`}
          >
            Users ({users.length})
          </button>
          <button
            type="button"
            onClick={() => setTab("audit")}
            className={`min-h-[36px] flex-1 rounded-sm px-3 text-xs font-medium sm:flex-none ${
              tab === "audit" ? "bg-navy-950 text-white" : "text-muted hover:text-ink"
            }`}
          >
            Audit ({auditLogs.length})
          </button>
        </div>
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Filter by company, owner, or user..."
          className="h-10 w-full rounded border border-border bg-surface px-3 text-sm sm:w-72"
        />
      </div>

      {loading ? (
        <div className="h-56 animate-pulse rounded border border-border bg-surface" />
      ) : tab === "companies" ? (
        <Panel className="rounded">
          <PanelHeader title="Companies" description="Manage company details, limits, and access" />
          <div className="divide-y divide-border">
            {filteredCompanies.length === 0 ? (
              <div className="p-6 text-center text-xs text-muted">No companies found.</div>
            ) : (
              filteredCompanies.map((c) => (
                <div
                  key={c.organization_id}
                  className="flex flex-col gap-3 p-4 text-xs sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-baseline gap-2.5">
                      <span className="text-sm font-semibold text-ink">{c.name}</span>
                      <span className="text-xs font-medium text-muted">
                        {ACCESS_LABEL[c.status] ?? c.status} · {c.plan_name}
                      </span>
                    </div>
                    <div className="text-muted">
                      Owner: <span className="font-medium text-ink">{c.owner_email ?? "Unassigned"}</span> · Created{" "}
                      {formatDate(c.created_at)}
                    </div>
                    <div className="flex flex-wrap gap-4 pt-0.5 text-xs text-muted tabular-nums">
                      <span>
                        Users: <strong className="text-ink">{c.users_count}</strong>/{c.max_users}
                      </span>
                      <span>
                        Vehicles: <strong className="text-ink">{c.vehicles_count}</strong>/{c.max_vehicles}
                      </span>
                      <span>
                        Trips (Month): <strong className="text-ink">{c.monthly_trips_count}</strong>/
                        {c.max_monthly_trips}
                      </span>
                      <span>
                        Invoices: <strong className="text-ink">{c.invoices_count}</strong>
                      </span>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button size="sm" variant="secondary" onClick={() => startEdit(c)}>
                      Edit
                    </Button>
                    {c.status !== "archived" && (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          setEditingOrg(null);
                          setArchiveTarget(c);
                          setArchiveConfirmText("");
                          setArchiveReason("");
                        }}
                        className="border-danger-border text-danger-text hover:bg-danger-bg"
                      >
                        Archive
                      </Button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </Panel>
      ) : tab === "users" ? (
        <Panel className="rounded">
          <PanelHeader title="Platform Users" description="Manage user access across companies" />
          <div className="divide-y divide-border">
            {filteredUsers.length === 0 ? (
              <div className="p-6 text-center text-xs text-muted">No users found.</div>
            ) : (
              filteredUsers.map((u, idx) => (
                <div
                  key={`${u.user_id}-${u.organization_id ?? idx}`}
                  className="flex flex-col gap-2 p-4 text-xs sm:flex-row sm:items-center sm:justify-between"
                >
                  <div>
                    <div className="font-semibold text-ink">
                      {u.full_name} <span className="font-normal text-muted">({u.email})</span>
                    </div>
                    <div className="mt-0.5 text-muted">
                      Company: <span className="font-medium text-ink">{u.organization_name ?? "None"}</span> · Role:{" "}
                      {u.role_name ?? "Unassigned"} · Status:{" "}
                      <span className="font-medium text-ink">{u.member_status ?? "Unassigned"}</span>
                    </div>
                  </div>
                  {u.organization_id && (
                    <div className="flex flex-wrap items-center gap-2">
                      {u.member_status === "active" ? (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => void updateMemberAccess(u.organization_id!, u.user_id, "suspended")}
                        >
                          Suspend
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => void updateMemberAccess(u.organization_id!, u.user_id, "active")}
                        >
                          Enable
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => void updateMemberAccess(u.organization_id!, u.user_id, "removed")}
                        className="border-danger-border text-danger-text hover:bg-danger-bg"
                      >
                        Remove
                      </Button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </Panel>
      ) : (
        <Panel className="rounded">
          <PanelHeader title="Platform Audit Log" description="Immutable log of superadmin actions" />
          <div className="divide-y divide-border">
            {auditLogs.length === 0 ? (
              <div className="p-6 text-center text-xs text-muted">No platform audit entries yet.</div>
            ) : (
              auditLogs.map((a) => (
                <div key={a.id} className="flex flex-col gap-1 p-4 text-xs sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <div className="font-semibold text-ink">{a.action}</div>
                    <div className="font-mono text-[11px] text-muted">{JSON.stringify(a.details)}</div>
                  </div>
                  <span className="text-muted">{formatDate(a.created_at)}</span>
                </div>
              ))
            )}
          </div>
        </Panel>
      )}
    </div>
  );
}
