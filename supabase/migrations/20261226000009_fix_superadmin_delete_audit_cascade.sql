-- Migration 009: Allow superadmin_delete_company to cascade-delete audit_logs safely
-- Rollback: supabase/rollbacks/20261226000009_fix_superadmin_delete_audit_cascade.rollback.sql

CREATE OR REPLACE FUNCTION public.prevent_audit_log_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' AND current_setting('app.bypass_audit_lock', true) = 'on' THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'Audit logs are append-only and cannot be modified or deleted.';
END;
$$;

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
  PERFORM set_config('app.bypass_audit_lock', 'on', true);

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

NOTIFY pgrst, 'reload schema';
