-- Migration 007: Platform Superadmin, Company Limits & Usage Tracking, and Isolated Owner Provisioning
-- Rollback: supabase/rollbacks/20261226000007_platform_superadmin_and_limits.rollback.sql

-- 1. Platform Admins table (strictly separate from tenant organization_members)
CREATE TABLE IF NOT EXISTS public.platform_admins (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.platform_admins ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Platform admins view self" ON public.platform_admins;
CREATE POLICY "Platform admins view self"
  ON public.platform_admins FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

-- Seed platform owner if already registered in auth.users
INSERT INTO public.platform_admins (user_id, email)
SELECT id, email
FROM auth.users
WHERE lower(email) = 'imdeenathayalan@gmail.com'
ON CONFLICT (user_id) DO NOTHING;

-- 2. Helper function to check platform superadmin status
CREATE OR REPLACE FUNCTION public.is_platform_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.platform_admins pa
    WHERE pa.user_id = (SELECT auth.uid())
  );
$$;

REVOKE ALL ON FUNCTION public.is_platform_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_platform_admin() TO authenticated;

-- 3. Organization Limits & Subscription/Usage Controls
CREATE TABLE IF NOT EXISTS public.organization_limits (
  organization_id UUID PRIMARY KEY REFERENCES public.organizations(id) ON DELETE CASCADE,
  plan_name TEXT NOT NULL DEFAULT 'standard',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'trial', 'suspended')),
  max_users INTEGER NOT NULL DEFAULT 15 CHECK (max_users > 0),
  max_vehicles INTEGER NOT NULL DEFAULT 25 CHECK (max_vehicles > 0),
  max_monthly_trips INTEGER NOT NULL DEFAULT 1000 CHECK (max_monthly_trips > 0),
  notes TEXT,
  updated_by UUID REFERENCES auth.users(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.organization_limits ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "View own org limits or superadmin" ON public.organization_limits;
CREATE POLICY "View own org limits or superadmin"
  ON public.organization_limits FOR SELECT TO authenticated
  USING (public.is_platform_admin() OR public.is_org_member(organization_id));

-- Backfill limits for existing organizations
INSERT INTO public.organization_limits (organization_id)
SELECT id FROM public.organizations
ON CONFLICT (organization_id) DO NOTHING;

-- 4. Pending Owner Invitations (when Superadmin provisions a company before owner signs up)
CREATE TABLE IF NOT EXISTS public.pending_owner_invitations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  role_id UUID NOT NULL REFERENCES public.roles(id) ON DELETE CASCADE,
  branch_id UUID REFERENCES public.branches(id) ON DELETE SET NULL,
  invited_by UUID REFERENCES auth.users(id),
  claimed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (organization_id, email)
);

ALTER TABLE public.pending_owner_invitations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Platform admin manage invitations" ON public.pending_owner_invitations;
CREATE POLICY "Platform admin manage invitations"
  ON public.pending_owner_invitations FOR ALL TO authenticated
  USING (public.is_platform_admin())
  WITH CHECK (public.is_platform_admin());

-- 5. Enforce Organization Limits in Postgres Triggers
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
  WHERE organization_id = NEW.organization_id;

  IF NOT FOUND THEN
    RETURN NEW;
  END IF;

  IF v_limits.status = 'suspended' THEN
    RAISE EXCEPTION 'Organization is suspended. Contact platform administrator.';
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

DROP TRIGGER IF EXISTS trg_enforce_user_limit ON public.organization_members;
CREATE TRIGGER trg_enforce_user_limit
  BEFORE INSERT ON public.organization_members
  FOR EACH ROW EXECUTE FUNCTION public.enforce_org_limits();

DROP TRIGGER IF EXISTS trg_enforce_vehicle_limit ON public.vehicles;
CREATE TRIGGER trg_enforce_vehicle_limit
  BEFORE INSERT ON public.vehicles
  FOR EACH ROW EXECUTE FUNCTION public.enforce_org_limits();

DROP TRIGGER IF EXISTS trg_enforce_trip_limit ON public.trips;
CREATE TRIGGER trg_enforce_trip_limit
  BEFORE INSERT ON public.trips
  FOR EACH ROW EXECUTE FUNCTION public.enforce_org_limits();

-- 6. Superadmin RPC: Create Company + Isolated Owner Account
CREATE OR REPLACE FUNCTION public.superadmin_create_company(
  p_name TEXT,
  p_legal_name TEXT DEFAULT NULL,
  p_gstin TEXT DEFAULT NULL,
  p_branch_name TEXT DEFAULT 'Head Office',
  p_branch_code TEXT DEFAULT 'HO',
  p_owner_email TEXT DEFAULT NULL,
  p_plan_name TEXT DEFAULT 'standard',
  p_max_users INTEGER DEFAULT 15,
  p_max_vehicles INTEGER DEFAULT 25,
  p_max_monthly_trips INTEGER DEFAULT 1000
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := (SELECT auth.uid());
  v_org_id UUID;
  v_branch_id UUID;
  v_owner_role_id UUID;
  v_owner_uid UUID;
  v_clean_email TEXT := lower(trim(COALESCE(p_owner_email, '')));
  v_status TEXT := 'invited';
BEGIN
  IF NOT public.is_platform_admin() THEN
    RAISE EXCEPTION 'Forbidden: platform superadmin access required';
  END IF;

  IF length(trim(COALESCE(p_name, ''))) < 2 THEN
    RAISE EXCEPTION 'Company name is required';
  END IF;

  IF v_clean_email = '' THEN
    RAISE EXCEPTION 'Owner email is required';
  END IF;

  INSERT INTO public.organizations (name, legal_name, gstin)
  VALUES (trim(p_name), NULLIF(trim(COALESCE(p_legal_name, '')), ''), NULLIF(upper(trim(COALESCE(p_gstin, ''))), ''))
  RETURNING id INTO v_org_id;

  INSERT INTO public.branches (organization_id, code, name, is_head_office)
  VALUES (v_org_id, upper(trim(COALESCE(p_branch_code, 'HO'))), trim(COALESCE(p_branch_name, 'Head Office')), TRUE)
  RETURNING id INTO v_branch_id;

  INSERT INTO public.organization_limits (
    organization_id, plan_name, status, max_users, max_vehicles, max_monthly_trips, updated_by
  )
  VALUES (
    v_org_id,
    COALESCE(NULLIF(trim(p_plan_name), ''), 'standard'),
    'active',
    GREATEST(1, COALESCE(p_max_users, 15)),
    GREATEST(1, COALESCE(p_max_vehicles, 25)),
    GREATEST(1, COALESCE(p_max_monthly_trips, 1000)),
    v_uid
  );

  -- Default units
  INSERT INTO public.units (organization_id, code, name) VALUES
    (v_org_id, 'MT', 'Metric Ton'),
    (v_org_id, 'TON', 'Ton'),
    (v_org_id, 'CFT', 'Cubic Feet'),
    (v_org_id, 'LOAD', 'Tipper Load'),
    (v_org_id, 'TRIP', 'Trip')
  ON CONFLICT DO NOTHING;

  -- Default roles
  INSERT INTO public.roles (organization_id, slug, name, is_system)
  VALUES (v_org_id, 'owner', 'Owner / Super Admin', TRUE)
  RETURNING id INTO v_owner_role_id;

  INSERT INTO public.roles (organization_id, slug, name, is_system) VALUES
    (v_org_id, 'dispatcher', 'Dispatcher', TRUE),
    (v_org_id, 'accountant', 'Accountant', TRUE),
    (v_org_id, 'fleet_manager', 'Fleet Manager', TRUE),
    (v_org_id, 'hr_manager', 'HR Manager', TRUE),
    (v_org_id, 'driver', 'Driver', TRUE);

  -- Grant all permissions to Owner role
  INSERT INTO public.role_permissions (role_id, permission_key)
  SELECT v_owner_role_id, key FROM public.permissions
  ON CONFLICT DO NOTHING;

  -- Link existing auth user if already registered, else queue pending invitation
  SELECT id INTO v_owner_uid
  FROM auth.users
  WHERE lower(email) = v_clean_email
  LIMIT 1;

  IF v_owner_uid IS NOT NULL THEN
    INSERT INTO public.profiles (id, email, full_name)
    VALUES (v_owner_uid, v_clean_email, v_clean_email)
    ON CONFLICT (id) DO NOTHING;

    INSERT INTO public.organization_members (organization_id, branch_id, user_id, role_id, status)
    VALUES (v_org_id, v_branch_id, v_owner_uid, v_owner_role_id, 'active')
    ON CONFLICT (organization_id, user_id) DO UPDATE
      SET role_id = v_owner_role_id, status = 'active';
    v_status := 'active';
  ELSE
    INSERT INTO public.pending_owner_invitations (
      organization_id, email, role_id, branch_id, invited_by
    )
    VALUES (v_org_id, v_clean_email, v_owner_role_id, v_branch_id, v_uid)
    ON CONFLICT (organization_id, email) DO NOTHING;
  END IF;

  RETURN jsonb_build_object(
    'organization_id', v_org_id,
    'branch_id', v_branch_id,
    'owner_email', v_clean_email,
    'owner_status', v_status
  );
END;
$$;

REVOKE ALL ON FUNCTION public.superadmin_create_company(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, INTEGER, INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.superadmin_create_company(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, INTEGER, INTEGER) TO authenticated;

-- 7. Claim pending owner invitation when user logs in / signs up
CREATE OR REPLACE FUNCTION public.claim_pending_company_invitation()
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := (SELECT auth.uid());
  v_email TEXT;
  v_inv RECORD;
  v_claimed BOOLEAN := FALSE;
BEGIN
  IF v_uid IS NULL THEN
    RETURN FALSE;
  END IF;

  SELECT lower(email) INTO v_email FROM auth.users WHERE id = v_uid;
  IF v_email IS NULL THEN
    RETURN FALSE;
  END IF;

  FOR v_inv IN
    SELECT * FROM public.pending_owner_invitations
    WHERE lower(email) = v_email AND claimed_at IS NULL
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

REVOKE ALL ON FUNCTION public.claim_pending_company_invitation() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.claim_pending_company_invitation() TO authenticated;

-- 8. Superadmin RPC: List All Companies + Usage vs Limits
CREATE OR REPLACE FUNCTION public.superadmin_list_companies()
RETURNS TABLE (
  organization_id UUID,
  name TEXT,
  legal_name TEXT,
  gstin TEXT,
  plan_name TEXT,
  status TEXT,
  max_users INTEGER,
  max_vehicles INTEGER,
  max_monthly_trips INTEGER,
  users_count BIGINT,
  vehicles_count BIGINT,
  monthly_trips_count BIGINT,
  invoices_count BIGINT,
  owner_email TEXT,
  created_at TIMESTAMPTZ
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_month_start DATE := date_trunc('month', (now() AT TIME ZONE 'Asia/Kolkata'))::DATE;
BEGIN
  IF NOT public.is_platform_admin() THEN
    RAISE EXCEPTION 'Forbidden: platform superadmin access required';
  END IF;

  RETURN QUERY
  SELECT
    o.id,
    o.name,
    o.legal_name,
    o.gstin,
    COALESCE(ol.plan_name, 'standard'),
    COALESCE(ol.status, 'active'),
    COALESCE(ol.max_users, 15),
    COALESCE(ol.max_vehicles, 25),
    COALESCE(ol.max_monthly_trips, 1000),
    (SELECT COUNT(*) FROM public.organization_members om WHERE om.organization_id = o.id AND om.status = 'active'),
    (SELECT COUNT(*) FROM public.vehicles v WHERE v.organization_id = o.id AND v.is_active = TRUE),
    (SELECT COUNT(*) FROM public.trips t WHERE t.organization_id = o.id AND t.trip_date >= v_month_start),
    (SELECT COUNT(*) FROM public.sales_invoices si WHERE si.organization_id = o.id),
    COALESCE(
      (
        SELECT p.email
        FROM public.organization_members om
        JOIN public.roles r ON r.id = om.role_id AND r.slug = 'owner'
        JOIN public.profiles p ON p.id = om.user_id
        WHERE om.organization_id = o.id
        LIMIT 1
      ),
      (
        SELECT poi.email
        FROM public.pending_owner_invitations poi
        WHERE poi.organization_id = o.id AND poi.claimed_at IS NULL
        LIMIT 1
      )
    ),
    o.created_at
  FROM public.organizations o
  LEFT JOIN public.organization_limits ol ON ol.organization_id = o.id
  ORDER BY o.created_at DESC;
END;
$$;

REVOKE ALL ON FUNCTION public.superadmin_list_companies() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.superadmin_list_companies() TO authenticated;

-- 9. Superadmin RPC: Update Company Limits & Status
CREATE OR REPLACE FUNCTION public.superadmin_update_company_limits(
  p_org_id UUID,
  p_status TEXT,
  p_plan_name TEXT,
  p_max_users INTEGER,
  p_max_vehicles INTEGER,
  p_max_monthly_trips INTEGER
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

  IF p_status NOT IN ('active', 'trial', 'suspended') THEN
    RAISE EXCEPTION 'Invalid status';
  END IF;

  INSERT INTO public.organization_limits (
    organization_id, status, plan_name, max_users, max_vehicles, max_monthly_trips, updated_by, updated_at
  )
  VALUES (
    p_org_id,
    p_status,
    COALESCE(NULLIF(trim(p_plan_name), ''), 'standard'),
    GREATEST(1, p_max_users),
    GREATEST(1, p_max_vehicles),
    GREATEST(1, p_max_monthly_trips),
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

REVOKE ALL ON FUNCTION public.superadmin_update_company_limits(UUID, TEXT, TEXT, INTEGER, INTEGER, INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.superadmin_update_company_limits(UUID, TEXT, TEXT, INTEGER, INTEGER, INTEGER) TO authenticated;

-- 10. Superadmin RPC: List All Platform Users
CREATE OR REPLACE FUNCTION public.superadmin_list_all_users()
RETURNS TABLE (
  user_id UUID,
  email TEXT,
  full_name TEXT,
  organization_id UUID,
  organization_name TEXT,
  role_name TEXT,
  member_status TEXT,
  created_at TIMESTAMPTZ
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT public.is_platform_admin() THEN
    RAISE EXCEPTION 'Forbidden: platform superadmin access required';
  END IF;

  RETURN QUERY
  SELECT
    u.id,
    u.email::TEXT,
    COALESCE(p.full_name, u.email)::TEXT,
    om.organization_id,
    o.name,
    r.name,
    om.status,
    u.created_at
  FROM auth.users u
  LEFT JOIN public.profiles p ON p.id = u.id
  LEFT JOIN public.organization_members om ON om.user_id = u.id
  LEFT JOIN public.organizations o ON o.id = om.organization_id
  LEFT JOIN public.roles r ON r.id = om.role_id
  ORDER BY u.created_at DESC;
END;
$$;

REVOKE ALL ON FUNCTION public.superadmin_list_all_users() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.superadmin_list_all_users() TO authenticated;

NOTIFY pgrst, 'reload schema';
