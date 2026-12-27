-- Rollback for Migration 006: Speed Indexes & SQL KPIs
DROP INDEX IF EXISTS public.idx_trips_org_created_desc;
DROP INDEX IF EXISTS public.idx_approvals_org_pending;
DROP INDEX IF EXISTS public.idx_purchase_inv_org_posted;
DROP INDEX IF EXISTS public.idx_sales_inv_org_posted;
DROP INDEX IF EXISTS public.idx_vehicles_org_active;
DROP INDEX IF EXISTS public.idx_employees_org_user;
DROP INDEX IF EXISTS public.idx_role_perms_role;
DROP INDEX IF EXISTS public.idx_org_members_user_active;
DROP FUNCTION IF EXISTS public.get_dashboard_kpis(UUID, DATE);
DROP FUNCTION IF EXISTS public.get_my_tenant_context();
NOTIFY pgrst, 'reload schema';
