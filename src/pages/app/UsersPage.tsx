import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "@/context/auth-context";
import { getSupabase } from "@/lib/supabase/browser";
import { UsersManager } from "@/components/settings/users-manager";

interface UsersState {
  members: {
    id: string;
    user_id: string;
    role_id: string;
    status: "invited" | "active" | "suspended";
  }[];
  roles: { id: string; slug: string; name: string }[];
  employees: {
    id: string;
    full_name: string;
    employee_code: string;
    user_id: string | null;
    is_driver: boolean;
  }[];
}

export default function UsersPage() {
  const { ctx } = useAuth();
  const [data, setData] = useState<UsersState | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!ctx) return;
    setLoading(true);
    setError(null);
    try {
      const supabase = getSupabase();
      const [memRes, roleRes, empRes] = await Promise.all([
        supabase
          .from("organization_members")
          .select("id, user_id, role_id, status")
          .eq("organization_id", ctx.organizationId)
          .order("created_at", { ascending: false }),
        supabase
          .from("roles")
          .select("id, slug, name")
          .eq("organization_id", ctx.organizationId)
          .order("name"),
        supabase
          .from("employees")
          .select("id, full_name, employee_code, user_id, is_driver")
          .eq("organization_id", ctx.organizationId)
          .order("full_name"),
      ]);

      if (memRes.error) throw memRes.error;
      if (roleRes.error) throw roleRes.error;
      if (empRes.error) throw empRes.error;

      setData({
        members: (memRes.data ?? []) as UsersState["members"],
        roles: roleRes.data ?? [],
        employees: empRes.data ?? [],
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load users");
    } finally {
      setLoading(false);
    }
  }, [ctx]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!ctx) return null;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-ink">Users, Roles &amp; Driver Links</h1>
          <p className="text-xs text-muted">
            Manage organization access, role assignments, and employee login links
          </p>
        </div>
        <Link
          to="/settings"
          className="inline-flex h-9 items-center rounded-md border border-border bg-white px-3 text-xs font-medium text-ink hover:bg-canvas"
        >
          Back to Settings
        </Link>
      </div>

      {error && (
        <div className="rounded-md border border-danger-border bg-danger-bg px-3 py-2 text-xs text-danger-text">
          {error}
        </div>
      )}

      {loading && !data ? (
        <div className="h-56 animate-pulse rounded-md border border-border bg-white" />
      ) : data ? (
        <UsersManager
          members={data.members}
          roles={data.roles}
          employees={data.employees}
          onChanged={() => void load()}
        />
      ) : null}
    </div>
  );
}
