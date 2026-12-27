import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { User } from "@supabase/supabase-js";
import { getSupabase } from "@/lib/supabase/browser";
import { hasPermission, type ActiveTenantContext } from "@/lib/dal/context";

export type PlatformAdminStatus = "none" | "mfa_required" | "admin";

interface AuthContextValue {
  user: User | null;
  ctx: ActiveTenantContext | null;
  loading: boolean;
  needsOnboarding: boolean;
  isPlatformAdmin: boolean;
  platformAdminStatus: PlatformAdminStatus;
  can: (permission: string) => boolean;
  refreshContext: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [ctx, setCtx] = useState<ActiveTenantContext | null>(null);
  const [needsOnboarding, setNeedsOnboarding] = useState(false);
  const [isPlatformAdmin, setIsPlatformAdmin] = useState(false);
  const [platformAdminStatus, setPlatformAdminStatus] = useState<PlatformAdminStatus>("none");
  const [loading, setLoading] = useState(true);
  const loadedUserIdRef = useRef<string | null>(null);

  const loadTenantContext = useCallback(
    async (currentUser: User | null, opts?: { background?: boolean }) => {
      if (!currentUser) {
        loadedUserIdRef.current = null;
        setCtx(null);
        setNeedsOnboarding(false);
        setIsPlatformAdmin(false);
        setPlatformAdminStatus("none");
        setLoading(false);
        return;
      }

      if (!opts?.background && loadedUserIdRef.current !== currentUser.id) {
        setLoading(true);
      }
    const supabase = getSupabase();

    // Table-only platform admin check via Postgres RPC (no hardcoded emails in client bundle)
    const [statusRes] = await Promise.all([
      (supabase.rpc("get_platform_admin_status" as never) as unknown as Promise<{
        error: unknown;
        data: unknown;
      }>).then(
        async (r) => {
          if (!r.error && typeof r.data === "string") {
            return r.data as PlatformAdminStatus;
          }
          const fallback = (await supabase.rpc("is_platform_admin" as never)) as unknown as {
            data: unknown;
          };
          return fallback.data ? ("admin" as PlatformAdminStatus) : ("none" as PlatformAdminStatus);
        },
        () => "none" as PlatformAdminStatus,
      ),
      supabase.rpc("claim_pending_company_invitation" as never).then(
        () => null,
        () => null,
      ),
    ]);
    setPlatformAdminStatus(statusRes);
    setIsPlatformAdmin(statusRes === "admin");

    const { data, error } = await supabase.rpc("get_my_tenant_context");
    const row = Array.isArray(data) ? data[0] : data;

    if (!error && row) {
      setCtx({
        userId: row.user_id,
        email: row.email || currentUser.email || "",
        fullName: row.full_name || currentUser.email || "User",
        organizationId: row.organization_id,
        organizationName: row.organization_name,
        currencyCode: row.currency_code,
        branchId: row.branch_id,
        roleSlug: row.role_slug,
        roleName: row.role_name,
        permissions: new Set(row.permissions ?? []),
      });
      loadedUserIdRef.current = currentUser.id;
      setNeedsOnboarding(false);
      setLoading(false);
      return;
    }

    // Fallback if get_my_tenant_context RPC hasn't been applied yet (no embedded joins to avoid PGRST201)
    const { data: mem } = await supabase
      .from("organization_members")
      .select("id, organization_id, branch_id, role_id")
      .eq("user_id", currentUser.id)
      .eq("status", "active")
      .limit(1)
      .maybeSingle();

    if (!mem) {
      setCtx(null);
      setNeedsOnboarding(true);
      setLoading(false);
      return;
    }

    const [orgRes, roleRes, rolePermsRes] = await Promise.all([
      supabase
        .from("organizations")
        .select("id, name, currency_code")
        .eq("id", mem.organization_id)
        .maybeSingle(),
      supabase
        .from("roles")
        .select("id, slug, name")
        .eq("id", mem.role_id)
        .maybeSingle(),
      supabase
        .from("role_permissions")
        .select("permission_key")
        .eq("role_id", mem.role_id),
    ]);

    if (!orgRes.data || !roleRes.data) {
      setCtx(null);
      setNeedsOnboarding(true);
      setLoading(false);
      return;
    }

    setCtx({
      userId: currentUser.id,
      email: currentUser.email ?? "",
      fullName: (currentUser.user_metadata?.full_name as string) || currentUser.email || "User",
      organizationId: mem.organization_id,
      organizationName: orgRes.data.name,
      currencyCode: orgRes.data.currency_code,
      branchId: mem.branch_id,
      roleSlug: roleRes.data.slug,
      roleName: roleRes.data.name,
      permissions: new Set((rolePermsRes.data ?? []).map((p) => p.permission_key)),
    });
    loadedUserIdRef.current = currentUser.id;
    setNeedsOnboarding(false);
    setLoading(false);
  }, []);

  useEffect(() => {
    const supabase = getSupabase();
    supabase.auth.getSession().then(({ data: { session } }) => {
      const u = session?.user ?? null;
      setUser(u);
      void loadTenantContext(u);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      const u = session?.user ?? null;
      setUser(u);
      if (event === "TOKEN_REFRESHED" && u?.id && u.id === loadedUserIdRef.current) {
        return;
      }
      if (u?.id && u.id === loadedUserIdRef.current) {
        void loadTenantContext(u, { background: true });
        return;
      }
      void loadTenantContext(u);
    });

    return () => subscription.unsubscribe();
  }, [loadTenantContext]);

  const refreshContext = useCallback(async () => {
    const supabase = getSupabase();
    const {
      data: { session },
    } = await supabase.auth.getSession();
    await loadTenantContext(session?.user ?? null);
  }, [loadTenantContext]);

  const signOut = useCallback(async () => {
    const supabase = getSupabase();
    await supabase.auth.signOut();
    setUser(null);
    setCtx(null);
  }, []);

  const can = useCallback(
    (permission: string) => {
      if (!ctx) return false;
      return hasPermission(ctx, permission);
    },
    [ctx]
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        ctx,
        loading,
        needsOnboarding,
        isPlatformAdmin,
        platformAdminStatus,
        can,
        refreshContext,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const val = useContext(AuthContext);
  if (!val) throw new Error("useAuth must be used inside AuthProvider");
  return val;
}
