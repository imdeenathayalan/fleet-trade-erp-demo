-- Migration 010: Step 2 Security Hardening
-- 1. Platform admin MFA (AAL2) + table-only allowlist (no hardcoded emails) + platform_audit_logs
-- 2. Suspend/Archive instead of permanent company delete (preserves GST 72-month retention & audit immutability)
-- 3. Suspended/Archived orgs lose all read/write access via is_org_member & has_org_permission
-- 4. Self-escalation & last-owner protection triggers on organization_members & member_permissions
-- 5. Concurrent plan limit locking (FOR UPDATE) & expiring invitations
-- Rollback: supabase/rollbacks/20261226000010_step2_security_hardening.rollback.sql

-- 1. Platform Admins & Platform Audit Logs
ALTER TABLE public.platform_admins
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;

CREATE TABLE IF NOT EXISTS public.platform_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id UUID NOT NULL REFERENCES auth.users(id),
  action TEXT NOT NULL,
  target_organization_id UUID REFERENCES public.organizations(id) ON DELETE SET NULL,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.platform_audit_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Platform admins view platform audit logs" ON public.platform_audit_logs;
CREATE POLICY "Platform admins view platform audit logs"
  ON public.platform_audit_logs FOR SELECT TO authenticated
  USING (public.is_platform_admin());

DROP TRIGGER IF EXISTS trg_platform_audit_logs_immutable ON public.platform_audit_logs;
CREATE TRIGGER trg_platform_audit_logs_immutable
  BEFORE UPDATE OR DELETE ON public.platform_audit_logs
  FOR EACH ROW EXECUTE FUNCTION public.prevent_audit_log_mutation();

-- Restore strict append-only audit_logs (remove bypass)
CREATE OR REPLACE FUNCTION public.prevent_audit_log_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Audit logs are append-only and cannot be modified or deleted.';
END;
$$;

-- Platform admin status helper (used by UI to detect if MFA AAL2 step-up is needed)
CREATE OR REPLACE FUNCTION public.get_platform_admin_status()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT CASE
    WHEN NOT EXISTS (
      SELECT 1 FROM public.platform_admins pa
      WHERE pa.user_id = (SELECT auth.uid()) AND pa.is_active = TRUE
    ) THEN 'none'
    WHEN COALESCE(auth.jwt()->>'aal', 'aal1') = 'aal2' THEN 'admin'
    ELSE 'mfa_required'
  END;
$$;

REVOKE ALL ON FUNCTION public.get_platform_admin_status() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_platform_admin_status() TO authenticated;

-- Strict is_platform_admin(): table-only + active + MFA (AAL2)
CREATE OR REPLACE FUNCTION public.is_platform_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.platform_admins pa
    WHERE pa.user_id = (SELECT auth.uid())
      AND pa.is_active = TRUE
  )
  AND COALESCE(auth.jwt()->>'aal', 'aal1') = 'aal2';
$$;

REVOKE ALL ON FUNCTION public.is_platform_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_platform_admin() TO authenticated;

-- 2. Archive columns on organizations & organization_limits
ALTER TABLE public.organizations
  ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS archived_by UUID REFERENCES auth.users(id),
  ADD COLUMN IF NOT EXISTS archive_reason TEXT;

ALTER TABLE public.organization_limits
  DROP CONSTRAINT IF EXISTS organization_limits_status_check;

ALTER TABLE public.organization_limits
  ADD CONSTRAINT organization_limits_status_check
  CHECK (status IN ('active', 'trial', 'suspended', 'archived'));

-- Drop permanent cascade delete RPC (GST 72-month retention & audit immutability)
DROP FUNCTION IF EXISTS public.superadmin_delete_company(UUID);

-- Replace with superadmin_archive_company
CREATE OR REPLACE FUNCTION public.superadmin_archive_company(
  p_org_id UUID,
  p_reason TEXT DEFAULT 'Archived by platform administrator'
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := (SELECT auth.uid());
BEGIN
  IF NOT public.is_platform_admin() THEN
    RAISE EXCEPTION 'Forbidden: platform superadmin with MFA (AAL2) required';
  END IF;

  UPDATE public.organizations
  SET archived_at = now(),
      archived_by = v_uid,
      archive_reason = NULLIF(trim(COALESCE(p_reason, '')), ''),
      updated_at = now()
  WHERE id = p_org_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Company not found';
  END IF;

  INSERT INTO public.organization_limits (organization_id, status, updated_by, updated_at)
  VALUES (p_org_id, 'archived', v_uid, now())
  ON CONFLICT (organization_id) DO UPDATE
    SET status = 'archived', updated_by = v_uid, updated_at = now();

  INSERT INTO public.platform_audit_logs (actor_user_id, action, target_organization_id, details)
  VALUES (v_uid, 'archive_company', p_org_id, jsonb_build_object('reason', p_reason));
END;
$$;

REVOKE ALL ON FUNCTION public.superadmin_archive_company(UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.superadmin_archive_company(UUID, TEXT) TO authenticated;

-- Update superadmin_update_company to allow archived/suspended/active/trial & log to platform_audit_logs
CREATE OR REPLACE FUNCTION public.superadmin_update_company(
  p_org_id UUID,
  p_name TEXT,
  p_legal_name TEXT DEFAULT NULL,
  p_gstin TEXT DEFAULT NULL,
  p_status TEXT DEFAULT 'active',
  p_plan_name TEXT DEFAULT 'standard',
  p_max_users INTEGER DEFAULT 15,
  p_max_vehicles INTEGER DEFAULT 25,
  p_max_monthly_trips INTEGER DEFAULT 1000
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := (SELECT auth.uid());
BEGIN
  IF NOT public.is_platform_admin() THEN
    RAISE EXCEPTION 'Forbidden: platform superadmin with MFA (AAL2) required';
  END IF;

  IF length(trim(COALESCE(p_name, ''))) < 2 THEN
    RAISE EXCEPTION 'Company name is required';
  END IF;

  IF p_status NOT IN ('active', 'trial', 'suspended', 'archived') THEN
    RAISE EXCEPTION 'Invalid status';
  END IF;

  UPDATE public.organizations
  SET
    name = trim(p_name),
    legal_name = NULLIF(trim(COALESCE(p_legal_name, '')), ''),
    gstin = NULLIF(upper(trim(COALESCE(p_gstin, ''))), ''),
    archived_at = CASE WHEN p_status = 'archived' THEN COALESCE(archived_at, now()) ELSE NULL END,
    updated_at = now()
  WHERE id = p_org_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Company not found';
  END IF;

  INSERT INTO public.organization_limits (
    organization_id, status, plan_name, max_users, max_vehicles, max_monthly_trips, updated_by, updated_at
  )
  VALUES (
    p_org_id,
    p_status,
    COALESCE(NULLIF(trim(p_plan_name), ''), 'standard'),
    GREATEST(1, COALESCE(p_max_users, 15)),
    GREATEST(1, COALESCE(p_max_vehicles, 25)),
    GREATEST(1, COALESCE(p_max_monthly_trips, 1000)),
    v_uid,
    now()
  )
  ON CONFLICT (organization_id) DO UPDATE SET
    status = EXCLUDED.status,
    plan_name = EXCLUDED.plan_name,
    max_users = EXCLUDED.max_users,
    max_vehicles = EXCLUDED.max_vehicles,
    max_monthly_trips = EXCLUDED.max_monthly_trips,
    updated_by = EXCLUDED.updated_by,
    updated_at = now();

  INSERT INTO public.platform_audit_logs (actor_user_id, action, target_organization_id, details)
  VALUES (
    v_uid,
    'update_company',
    p_org_id,
    jsonb_build_object(
      'name', trim(p_name),
      'status', p_status,
      'plan_name', p_plan_name,
      'max_users', p_max_users,
      'max_vehicles', p_max_vehicles,
      'max_monthly_trips', p_max_monthly_trips
    )
  );
END;
$$;

-- Audit superadmin_create_company & superadmin_set_member_status
CREATE OR REPLACE FUNCTION public.superadmin_set_member_status(
  p_org_id UUID,
  p_user_id UUID,
  p_status TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := (SELECT auth.uid());
BEGIN
  IF NOT public.is_platform_admin() THEN
    RAISE EXCEPTION 'Forbidden: platform superadmin with MFA (AAL2) required';
  END IF;

  IF p_status = 'removed' THEN
    DELETE FROM public.organization_members
    WHERE organization_id = p_org_id AND user_id = p_user_id;
  ELSIF p_status IN ('active', 'suspended') THEN
    UPDATE public.organization_members
    SET status = p_status, updated_at = now()
    WHERE organization_id = p_org_id AND user_id = p_user_id;
  ELSE
    RAISE EXCEPTION 'Invalid member status';
  END IF;

  INSERT INTO public.platform_audit_logs (actor_user_id, action, target_organization_id, details)
  VALUES (v_uid, 'set_member_status', p_org_id, jsonb_build_object('target_user_id', p_user_id, 'status', p_status));
END;
$$;

-- 3. Suspended/Archived organizations lose ALL access immediately (reads + writes)
CREATE OR REPLACE FUNCTION public.is_org_member(p_org_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.organization_members om
    LEFT JOIN public.organization_limits ol ON ol.organization_id = om.organization_id
    WHERE om.organization_id = p_org_id
      AND om.user_id = (SELECT auth.uid())
      AND om.status = 'active'
      AND COALESCE(ol.status, 'active') NOT IN ('suspended', 'archived')
  );
$$;

CREATE OR REPLACE FUNCTION public.has_org_permission(p_org_id UUID, p_permission TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.organization_members om
    LEFT JOIN public.organization_limits ol ON ol.organization_id = om.organization_id
    WHERE om.organization_id = p_org_id
      AND om.user_id = (SELECT auth.uid())
      AND om.status = 'active'
      AND COALESCE(ol.status, 'active') NOT IN ('suspended', 'archived')
      AND NOT EXISTS (
        SELECT 1 FROM public.member_permissions mp
        WHERE mp.member_id = om.id AND mp.permission_key = p_permission AND mp.effect = 'deny'
      )
      AND (
        EXISTS (
          SELECT 1 FROM public.role_permissions rp
          WHERE rp.role_id = om.role_id AND rp.permission_key = p_permission
        )
        OR EXISTS (
          SELECT 1 FROM public.member_permissions mp
          WHERE mp.member_id = om.id AND mp.permission_key = p_permission AND mp.effect = 'allow'
        )
      )
  );
$$;

-- Also update get_my_tenant_context to exclude suspended/archived organizations
CREATE OR REPLACE FUNCTION public.get_my_tenant_context()
RETURNS TABLE (
  user_id UUID,
  email TEXT,
  full_name TEXT,
  organization_id UUID,
  organization_name TEXT,
  currency_code TEXT,
  branch_id UUID,
  role_slug TEXT,
  role_name TEXT,
  permissions TEXT[]
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  WITH me AS (
    SELECT (SELECT auth.uid()) AS uid
  ),
  mem AS (
    SELECT
      om.id AS member_id,
      om.user_id,
      om.organization_id,
      om.branch_id,
      o.name AS organization_name,
      o.currency_code,
      r.id AS role_id,
      r.slug AS role_slug,
      r.name AS role_name
    FROM public.organization_members om
    JOIN me ON me.uid = om.user_id
    JOIN public.organizations o ON o.id = om.organization_id
    JOIN public.roles r ON r.id = om.role_id
    LEFT JOIN public.organization_limits ol ON ol.organization_id = om.organization_id
    WHERE om.status = 'active'
      AND COALESCE(ol.status, 'active') NOT IN ('suspended', 'archived')
    LIMIT 1
  ),
  perms AS (
    SELECT COALESCE(array_agg(DISTINCT k), ARRAY[]::TEXT[]) AS keys
    FROM (
      SELECT rp.permission_key AS k
      FROM mem
      JOIN public.role_permissions rp ON rp.role_id = mem.role_id
      UNION
      SELECT mp.permission_key AS k
      FROM mem
      JOIN public.member_permissions mp ON mp.member_id = mem.member_id
      WHERE mp.effect = 'allow'
    ) granted
    WHERE NOT EXISTS (
      SELECT 1 FROM mem
      JOIN public.member_permissions mp ON mp.member_id = mem.member_id
      WHERE mp.permission_key = granted.k AND mp.effect = 'deny'
    )
  )
  SELECT
    mem.user_id,
    COALESCE(p.email, '')::TEXT,
    COALESCE(p.full_name, p.email, 'User')::TEXT,
    mem.organization_id,
    mem.organization_name,
    mem.currency_code,
    mem.branch_id,
    mem.role_slug,
    mem.role_name,
    perms.keys
  FROM mem
  LEFT JOIN public.profiles p ON p.id = mem.user_id
  CROSS JOIN perms;
$$;

-- 4. Prevent self-escalation and last-owner removal on organization_members & member_permissions
CREATE OR REPLACE FUNCTION public.guard_organization_member_changes()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := (SELECT auth.uid());
  v_old_slug TEXT;
  v_new_slug TEXT;
  v_other_owners BIGINT;
BEGIN
  IF public.is_platform_admin() THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF OLD.user_id = v_uid AND (NEW.role_id <> OLD.role_id OR NEW.status <> OLD.status) THEN
      RAISE EXCEPTION 'Users cannot change their own role or membership status.';
    END IF;
  END IF;

  SELECT slug INTO v_old_slug FROM public.roles WHERE id = OLD.role_id;
  IF TG_OP = 'UPDATE' THEN
    SELECT slug INTO v_new_slug FROM public.roles WHERE id = NEW.role_id;
  END IF;

  IF v_old_slug = 'owner' AND OLD.status = 'active' AND (
    TG_OP = 'DELETE' OR NEW.status <> 'active' OR v_new_slug <> 'owner'
  ) THEN
    SELECT COUNT(*) INTO v_other_owners
    FROM public.organization_members om
    JOIN public.roles r ON r.id = om.role_id
    WHERE om.organization_id = OLD.organization_id
      AND om.id <> OLD.id
      AND om.status = 'active'
      AND r.slug = 'owner';

    IF v_other_owners = 0 THEN
      RAISE EXCEPTION 'Organization must retain at least one active owner.';
    END IF;
  END IF;

  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_org_members ON public.organization_members;
CREATE TRIGGER trg_guard_org_members
  BEFORE UPDATE OR DELETE ON public.organization_members
  FOR EACH ROW EXECUTE FUNCTION public.guard_organization_member_changes();

CREATE OR REPLACE FUNCTION public.guard_member_permissions_self()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_target_uid UUID;
BEGIN
  IF public.is_platform_admin() THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;

  SELECT user_id INTO v_target_uid
  FROM public.organization_members
  WHERE id = COALESCE(NEW.member_id, OLD.member_id);

  IF v_target_uid = (SELECT auth.uid()) THEN
    RAISE EXCEPTION 'Users cannot modify their own permission overrides.';
  END IF;

  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_member_permissions ON public.member_permissions;
CREATE TRIGGER trg_guard_member_permissions
  BEFORE INSERT OR UPDATE OR DELETE ON public.member_permissions
  FOR EACH ROW EXECUTE FUNCTION public.guard_member_permissions_self();

-- 5. Concurrent-safe plan limit enforcement (FOR UPDATE)
CREATE OR REPLACE FUNCTION public.enforce_org_limits()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_limits public.organization_limits%ROWTYPE;
  v_count BIGINT;
  v_month_start DATE := date_trunc('month', (now() AT TIME ZONE 'Asia/Kolkata'))::DATE;
BEGIN
  SELECT * INTO v_limits
  FROM public.organization_limits
  WHERE organization_id = NEW.organization_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN NEW;
  END IF;

  IF v_limits.status IN ('suspended', 'archived') THEN
    RAISE EXCEPTION 'Organization is %. Contact platform administrator.', v_limits.status;
  END IF;

  IF TG_TABLE_NAME = 'organization_members' THEN
    SELECT COUNT(*) INTO v_count
    FROM public.organization_members
    WHERE organization_id = NEW.organization_id AND status = 'active';
    IF v_count >= v_limits.max_users THEN
      RAISE EXCEPTION 'User limit (%) reached for this organization.', v_limits.max_users;
    END IF;
  ELSIF TG_TABLE_NAME = 'vehicles' THEN
    SELECT COUNT(*) INTO v_count
    FROM public.vehicles
    WHERE organization_id = NEW.organization_id AND is_active = TRUE;
    IF v_count >= v_limits.max_vehicles THEN
      RAISE EXCEPTION 'Vehicle limit (%) reached for this organization.', v_limits.max_vehicles;
    END IF;
  ELSIF TG_TABLE_NAME = 'trips' THEN
    SELECT COUNT(*) INTO v_count
    FROM public.trips
    WHERE organization_id = NEW.organization_id AND trip_date >= v_month_start;
    IF v_count >= v_limits.max_monthly_trips THEN
      RAISE EXCEPTION 'Monthly trip limit (%) reached for this organization.', v_limits.max_monthly_trips;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- 6. Expiring invitations bound to verified email
ALTER TABLE public.pending_owner_invitations
  ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ NOT NULL DEFAULT (now() + interval '7 days');

CREATE OR REPLACE FUNCTION public.claim_pending_company_invitation()
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := (SELECT auth.uid());
  v_email TEXT;
  v_confirmed TIMESTAMPTZ;
  v_inv RECORD;
  v_claimed BOOLEAN := FALSE;
BEGIN
  IF v_uid IS NULL THEN
    RETURN FALSE;
  END IF;

  SELECT lower(email), email_confirmed_at INTO v_email, v_confirmed
  FROM auth.users WHERE id = v_uid;

  IF v_email IS NULL OR v_confirmed IS NULL THEN
    RETURN FALSE;
  END IF;

  FOR v_inv IN
    SELECT * FROM public.pending_owner_invitations
    WHERE lower(email) = v_email
      AND claimed_at IS NULL
      AND expires_at > now()
    FOR UPDATE
  LOOP
    INSERT INTO public.profiles (id, email, full_name)
    VALUES (v_uid, v_email, v_email)
    ON CONFLICT (id) DO NOTHING;

    INSERT INTO public.organization_members (organization_id, branch_id, user_id, role_id, status)
    VALUES (v_inv.organization_id, v_inv.branch_id, v_uid, v_inv.role_id, 'active')
    ON CONFLICT (organization_id, user_id) DO NOTHING;

    UPDATE public.pending_owner_invitations
    SET claimed_at = now()
    WHERE id = v_inv.id;

    v_claimed := TRUE;
  END LOOP;

  RETURN v_claimed;
END;
$$;

NOTIFY pgrst, 'reload schema';
