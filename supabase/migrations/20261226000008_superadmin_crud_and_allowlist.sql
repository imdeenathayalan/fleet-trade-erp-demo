-- Migration 008: Superadmin Allowlist (2 emails) + Full Company & User CRUD
-- Rollback: supabase/rollbacks/20261226000008_superadmin_crud_and_allowlist.rollback.sql

-- 1. Restrict platform_admins strictly to inaivosoftwares@gmail.com and imdeenathayalan@gmail.com
DELETE FROM public.platform_admins
WHERE lower(email) NOT IN ('inaivosoftwares@gmail.com', 'imdeenathayalan@gmail.com');

INSERT INTO public.platform_admins (user_id, email)
SELECT id, email
FROM auth.users
WHERE lower(email) IN ('inaivosoftwares@gmail.com', 'imdeenathayalan@gmail.com')
ON CONFLICT (user_id) DO UPDATE SET email = EXCLUDED.email;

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
    JOIN auth.users u ON u.id = pa.user_id
    WHERE pa.user_id = (SELECT auth.uid())
      AND lower(u.email) IN ('inaivosoftwares@gmail.com', 'imdeenathayalan@gmail.com')
  );
$$;

REVOKE ALL ON FUNCTION public.is_platform_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_platform_admin() TO authenticated;

-- 2. Full Update Company (Details + Limits + Access Status)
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
BEGIN
  IF NOT public.is_platform_admin() THEN
    RAISE EXCEPTION 'Forbidden: platform superadmin access required';
  END IF;

  IF length(trim(COALESCE(p_name, ''))) < 2 THEN
    RAISE EXCEPTION 'Company name is required';
  END IF;

  IF p_status NOT IN ('active', 'trial', 'suspended') THEN
    RAISE EXCEPTION 'Invalid status';
  END IF;

  UPDATE public.organizations
  SET
    name = trim(p_name),
    legal_name = NULLIF(trim(COALESCE(p_legal_name, '')), ''),
    gstin = NULLIF(upper(trim(COALESCE(p_gstin, ''))), ''),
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
    (SELECT auth.uid()),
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
END;
$$;

REVOKE ALL ON FUNCTION public.superadmin_update_company(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, INTEGER, INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.superadmin_update_company(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, INTEGER, INTEGER) TO authenticated;

-- 3. Delete Company (Full isolated tenant removal)
CREATE OR REPLACE FUNCTION public.superadmin_delete_company(p_org_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT public.is_platform_admin() THEN
    RAISE EXCEPTION 'Forbidden: platform superadmin access required';
  END IF;

  PERFORM set_config('app.bypass_invoice_lock', 'on', true);

  UPDATE public.profiles
  SET default_organization_id = NULL
  WHERE default_organization_id = p_org_id;

  DELETE FROM public.organizations
  WHERE id = p_org_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Company not found';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.superadmin_delete_company(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.superadmin_delete_company(UUID) TO authenticated;

-- 4. Superadmin User Access Control (Activate / Suspend / Remove from Company)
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
BEGIN
  IF NOT public.is_platform_admin() THEN
    RAISE EXCEPTION 'Forbidden: platform superadmin access required';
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
END;
$$;

REVOKE ALL ON FUNCTION public.superadmin_set_member_status(UUID, UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.superadmin_set_member_status(UUID, UUID, TEXT) TO authenticated;

NOTIFY pgrst, 'reload schema';
