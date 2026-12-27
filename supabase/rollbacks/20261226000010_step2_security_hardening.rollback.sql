-- Rollback for Migration 010
DROP TRIGGER IF EXISTS trg_guard_member_permissions ON public.member_permissions;
DROP FUNCTION IF EXISTS public.guard_member_permissions_self();
DROP TRIGGER IF EXISTS trg_guard_org_members ON public.organization_members;
DROP FUNCTION IF EXISTS public.guard_organization_member_changes();
DROP FUNCTION IF EXISTS public.superadmin_archive_company(UUID, TEXT);
DROP FUNCTION IF EXISTS public.get_platform_admin_status();
DROP TABLE IF EXISTS public.platform_audit_logs;
