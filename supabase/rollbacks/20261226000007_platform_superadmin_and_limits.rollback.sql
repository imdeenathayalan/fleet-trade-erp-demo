-- Rollback for Migration 007: Platform Superadmin, Company Limits & Isolated Owner Provisioning
DROP FUNCTION IF EXISTS public.superadmin_list_all_users();
DROP FUNCTION IF EXISTS public.superadmin_update_company_limits(UUID, TEXT, TEXT, INTEGER, INTEGER, INTEGER);
DROP FUNCTION IF EXISTS public.superadmin_list_companies();
DROP FUNCTION IF EXISTS public.claim_pending_company_invitation();
DROP FUNCTION IF EXISTS public.superadmin_create_company(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, INTEGER, INTEGER);

DROP TRIGGER IF EXISTS trg_enforce_trip_limit ON public.trips;
DROP TRIGGER IF EXISTS trg_enforce_vehicle_limit ON public.vehicles;
DROP TRIGGER IF EXISTS trg_enforce_user_limit ON public.organization_members;
DROP FUNCTION IF EXISTS public.enforce_org_limits();

DROP TABLE IF EXISTS public.pending_owner_invitations;
DROP TABLE IF EXISTS public.organization_limits;
DROP FUNCTION IF EXISTS public.is_platform_admin();
DROP TABLE IF EXISTS public.platform_admins;
